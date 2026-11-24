// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {WarrantyHook, IWarrantedPositions} from "../src/WarrantyHook.sol";
import {UniswapReferencePrice, IV3ReferenceFactory} from "../src/UniswapReferencePrice.sol";
import {DemoToken} from "../test/fixtures/DemoToken.sol";
import {PoolActions} from "../test/fixtures/PoolActions.sol";
import {HookFactory} from "../test/fixtures/HookFactory.sol";
import {ReferenceMarket, ITestV3Factory} from "../test/fixtures/ReferenceMarket.sol";

/// @dev Demo-only actor to keep the curator and treasury on distinct addresses with a single testnet signer.
contract DemoCurator {
    address private immutable operator;

    constructor(address operator_) {
        operator = operator_;
    }

    function fund(RoundVault round, DemoToken usdc, uint256 cap) external {
        require(msg.sender == operator);
        require(usdc.approve(address(round), cap));
        round.fundBond();
    }

    function move(RoundVault round, int24 lower, int24 upper, uint128 liquidity) external {
        require(msg.sender == operator);
        round.start(lower, upper, liquidity);
    }

    function claim(RoundVault round) external {
        require(msg.sender == operator);
        round.claim();
    }
}

abstract contract DemoConfig is Script {
    IPoolManager internal constant MANAGER = IPoolManager(0x00B036B58a818B1BC34d502D3fE730Db729e62AC);
    address internal constant V3_FACTORY = 0x1F98431c8aD98523631AE4a59f267346ea31F984;
    uint128 internal constant L = 5e15;
    uint128 internal constant WETH_BUDGET = 15 ether;
    uint128 internal constant USDC_BUDGET = 50_000e6;
    uint128 internal constant CAP = 100e6;
    uint32 internal constant WINDOW = 60;

    struct Market {
        DemoToken weth;
        DemoToken usdc;
        DemoToken token0;
        DemoToken token1;
        ReferenceMarket referenceMarket;
        UniswapReferencePrice price;
        PoolActions actions;
        DemoCurator curator;
        int24 center;
    }

    function _market(address sender) internal returns (Market memory market) {
        market.weth =
            DemoToken(_deploy("DemoToken.sol:DemoToken", abi.encode("Warranty Demo WETH", "demoWETH", uint8(18))));
        market.usdc =
            DemoToken(_deploy("DemoToken.sol:DemoToken", abi.encode("Warranty Demo USDC", "demoUSDC", uint8(6))));
        bool wethIs0 = address(market.weth) < address(market.usdc);
        (market.token0, market.token1) = wethIs0 ? (market.weth, market.usdc) : (market.usdc, market.weth);
        market.center = wethIs0 ? int24(-200280) : int24(200280);
        market.referenceMarket = ReferenceMarket(
            _deploy(
                "ReferenceMarket.sol:ReferenceMarket",
                abi.encode(V3_FACTORY, market.weth, market.usdc, TickMath.getSqrtPriceAtTick(market.center))
            )
        );
        market.price = UniswapReferencePrice(
            _deploy(
                "UniswapReferencePrice.sol:UniswapReferencePrice",
                abi.encode(
                    V3_FACTORY,
                    market.referenceMarket.pool(),
                    market.weth,
                    market.usdc,
                    uint24(3000),
                    WINDOW,
                    uint32(3600),
                    L
                )
            )
        );
        market.actions = PoolActions(_deploy("PoolActions.sol:PoolActions", abi.encode(MANAGER)));
        market.curator = DemoCurator(_deploy("DeployDemo.s.sol:DemoCurator", abi.encode(sender)));

        market.weth.mint(sender, 5_000 ether);
        market.usdc.mint(sender, 10_000_000e6);
        market.usdc.mint(address(market.curator), 2 * CAP);
        require(market.weth.approve(address(market.referenceMarket), type(uint256).max));
        require(market.usdc.approve(address(market.referenceMarket), type(uint256).max));
        require(market.weth.approve(address(market.actions), type(uint256).max));
        require(market.usdc.approve(address(market.actions), type(uint256).max));
        market.referenceMarket.seed(market.center - 1800, market.center + 1800, 20 * L);
    }

    function _round(HookFactory factory, Market memory market, address sender) internal returns (RoundVault round) {
        bytes32 salt = factory.mine(MANAGER, sender);
        WarrantyHook hook = factory.create(MANAGER, sender, salt);
        PoolKey memory key = PoolKey(
            Currency.wrap(address(market.token0)),
            Currency.wrap(address(market.token1)),
            3000,
            60,
            IHooks(address(hook))
        );
        int24 center = market.center;
        RoundVault.Terms memory terms =
            RoundVault.Terms(center - 600, center + 600, center - 1440, center + 1440, L, L, CAP, 2_000, WINDOW, 1800);
        round = RoundVault(
            _deploy("RoundVault.sol:RoundVault", abi.encode(MANAGER, key, sender, market.curator, market.price, terms))
        );
        hook.bind(key, IWarrantedPositions(address(round)));
        MANAGER.initialize(key, TickMath.getSqrtPriceAtTick(center));

        require(market.weth.approve(address(round), type(uint256).max));
        require(market.usdc.approve(address(round), type(uint256).max));
        if (round.wethIs0()) round.fundTreasury(WETH_BUDGET, USDC_BUDGET);
        else round.fundTreasury(USDC_BUDGET, WETH_BUDGET);
        market.curator.fund(round, market.usdc, CAP);
        market.actions.modify(key, IPoolManager.ModifyLiquidityParams(center - 1800, center + 1800, 20 * int128(L), 0));
        console2.log("WarrantyHook", address(hook));
        console2.log("RoundVault", address(round));
    }

    function _deploy(string memory artifact, bytes memory args) internal returns (address result) {
        bytes memory initCode = abi.encodePacked(vm.getCode(artifact), args);
        assembly ("memory-safe") {
            result := create(0, add(initCode, 32), mload(initCode))
        }
        require(result != address(0), "fixture deployment failed");
    }

    function _key(RoundVault round) internal view returns (PoolKey memory) {
        (Currency first, Currency second, uint24 fee, int24 tickSpacing, IHooks hook) = round.poolKey();
        return PoolKey(first, second, fee, tickSpacing, hook);
    }
}

/// @notice Deploy two independent warranty rounds and one separate v3 reference market on Unichain Sepolia.
contract DeployDemo is DemoConfig {
    function run() external returns (address winRound, address lossRound) {
        require(block.chainid == 1301, "Unichain Sepolia only");
        require(address(MANAGER).code.length != 0 && V3_FACTORY.code.length != 0, "missing Uniswap deployments");
        address sender = vm.envAddress("DEMO_SENDER");

        vm.startBroadcast(sender);
        Market memory market = _market(sender);
        HookFactory factory = HookFactory(_deploy("HookFactory.sol:HookFactory", ""));
        winRound = address(_round(factory, market, sender));
        lossRound = address(_round(factory, market, sender));
        vm.stopBroadcast();

        console2.log("WIN_ROUND", winRound);
        console2.log("LOSS_ROUND", lossRound);
        console2.log("REFERENCE_MARKET", address(market.referenceMarket));
        console2.log("REFERENCE_PRICE", address(market.price));
        console2.log("POOL_ACTIONS", address(market.actions));
        console2.log("DEMO_CURATOR", address(market.curator));
        console2.log("DEMO_WETH", address(market.weth));
        console2.log("DEMO_USDC", address(market.usdc));
    }
}
