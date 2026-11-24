// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {WarrantyHook, IWarrantedPositions} from "../../src/WarrantyHook.sol";
import {RoundVault, IReferencePrice} from "../../src/RoundVault.sol";
import {HookFactory} from "./HookFactory.sol";
import {PoolActions} from "./PoolActions.sol";
import {DemoToken} from "./DemoToken.sol";
import {MockReference} from "./MockReference.sol";

abstract contract RoundFixture is Test {
    using StateLibrary for IPoolManager;

    address internal constant TREASURY = address(0x7000);
    address internal constant CURATOR = address(0x8000);
    address internal constant KEEPER = address(0x9000);
    uint128 internal constant CAP = 100e6;
    uint128 internal constant BUDGET = 1e12;
    uint128 internal constant SEED = 1e13;
    IPoolManager internal manager;
    WarrantyHook internal hook;
    RoundVault internal vault;
    PoolActions internal actions;
    DemoToken internal weth;
    DemoToken internal usdc;
    DemoToken internal token0;
    DemoToken internal token1;
    MockReference internal oracle;
    PoolKey internal key;

    function setUp() public virtual {
        manager = block.chainid == 1301
            ? IPoolManager(0x00B036B58a818B1BC34d502D3fE730Db729e62AC)
            : IPoolManager(address(new PoolManager(address(this))));
        weth = new DemoToken("Demo WETH", "WETH", 18);
        usdc = new DemoToken("Demo USDC", "USDC", 6);
        (token0, token1) = address(weth) < address(usdc) ? (weth, usdc) : (usdc, weth);
        oracle = new MockReference(address(weth), address(usdc), 2_000e6);
        vault = _createRound(oracle, _terms(), 1 << 96);
        actions = new PoolActions(manager);
        token0.mint(TREASURY, 10 * BUDGET);
        token1.mint(TREASURY, 10 * BUDGET);
        usdc.mint(CURATOR, CAP);
        token0.mint(address(this), 100 * BUDGET);
        token1.mint(address(this), 100 * BUDGET);
        vm.startPrank(TREASURY);
        token0.approve(address(vault), type(uint256).max);
        token1.approve(address(vault), type(uint256).max);
        vm.stopPrank();
        vm.prank(CURATOR);
        usdc.approve(address(vault), type(uint256).max);
        token0.approve(address(actions), type(uint256).max);
        token1.approve(address(actions), type(uint256).max);
    }

    function _createRound(IReferencePrice price, RoundVault.Terms memory roundTerms, uint160 sqrtPrice)
        internal
        returns (RoundVault round)
    {
        HookFactory factory = new HookFactory();
        hook = factory.create(manager, address(this), factory.mine(manager, address(this)));
        key = PoolKey(Currency.wrap(address(token0)), Currency.wrap(address(token1)), 3000, 60, IHooks(address(hook)));
        round = new RoundVault(manager, key, TREASURY, CURATOR, price, roundTerms);
        hook.bind(key, IWarrantedPositions(address(round)));
        manager.initialize(key, sqrtPrice);
    }

    function _terms() internal pure returns (RoundVault.Terms memory) {
        return RoundVault.Terms(-600, 600, -2400, 2400, SEED, 1e10, CAP, 2_000, 60, 300);
    }

    function _fund() internal {
        vm.prank(TREASURY);
        vault.fundTreasury(BUDGET, BUDGET);
        vm.prank(CURATOR);
        vault.fundBond();
    }

    function _move() internal {
        vm.prank(CURATOR);
        vault.start(-300, 300, 2 * SEED);
    }

    function _coreLiquidity(int24 lower, int24 upper, bytes32 salt) internal view returns (uint128 liquidity) {
        (liquidity,,) = manager.getPositionInfo(vault.poolId(), address(vault), lower, upper, salt);
    }
}
