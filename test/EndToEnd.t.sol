// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Vm} from "forge-std/Vm.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {UniswapReferencePrice, IV3ReferenceFactory} from "../src/UniswapReferencePrice.sol";
import {RoundFixture} from "./fixtures/RoundFixture.sol";
import {ReferenceMarket, ITestV3Factory} from "./fixtures/ReferenceMarket.sol";

contract EndToEndTest is RoundFixture {
    uint128 private constant LIQUIDITY = 5e15;
    uint128 private constant WETH_BUDGET = 15 ether;
    uint128 private constant USDC_BUDGET = 50_000e6;
    ReferenceMarket private refMarket;
    int24 private center;

    function setUp() public override {
        if (block.timestamp < 1_000_000) vm.warp(1_000_000);
        super.setUp();
        center = address(weth) < address(usdc) ? int24(-200280) : int24(200280);
        refMarket = new ReferenceMarket(
            ITestV3Factory(_localFactory()), address(weth), address(usdc), TickMath.getSqrtPriceAtTick(center)
        );
        weth.mint(address(this), 5_000 ether);
        usdc.mint(address(this), 10_000_000e6);
        weth.approve(address(refMarket), type(uint256).max);
        usdc.approve(address(refMarket), type(uint256).max);
        refMarket.seed(center - 1800, center + 1800, 20 * LIQUIDITY);
    }

    function testRealV3AndV4CuratorKeepsPositivePerformanceShare() public {
        _start();
        _oscillate(8);
        vm.warp(vault.maturity());
        _assertSettlement(true, false);
    }

    function testRealV3AndV4HigherTrialFeesCanStillTriggerBondPayment() public {
        _start();
        _oscillate(2);
        int24 terminal = center + 540;
        uint160 limit = TickMath.getSqrtPriceAtTick(terminal);
        actions.swap(key, false, token1.balanceOf(address(this)) / 4, limit);
        refMarket.swap(false, int256(token1.balanceOf(address(this)) / 4), limit);
        vm.warp(vault.maturity());
        _assertSettlement(false, true);
    }

    function _start() private {
        UniswapReferencePrice price = new UniswapReferencePrice(
            IV3ReferenceFactory(_factoryOf()), refMarket.pool(), address(weth), address(usdc), 3000, 60, 300, LIQUIDITY
        );
        RoundVault.Terms memory params = RoundVault.Terms(
            center - 600, center + 600, center - 1440, center + 1440, LIQUIDITY, LIQUIDITY, CAP, 2_000, 60, 300
        );
        vault = _createRound(price, params, TickMath.getSqrtPriceAtTick(center));
        weth.mint(TREASURY, 2 * WETH_BUDGET);
        usdc.mint(TREASURY, 2 * USDC_BUDGET + CAP);

        vm.startPrank(TREASURY);
        weth.approve(address(vault), type(uint256).max);
        usdc.approve(address(vault), type(uint256).max);
        if (vault.wethIs0()) vault.fundTreasury(WETH_BUDGET, USDC_BUDGET);
        else vault.fundTreasury(USDC_BUDGET, WETH_BUDGET);
        vm.stopPrank();

        vm.startPrank(CURATOR);
        usdc.approve(address(vault), CAP);
        vault.fundBond();
        vault.start(center - 300, center + 300, 2 * LIQUIDITY);
        vm.stopPrank();

        actions.modify(key, IPoolManager.ModifyLiquidityParams(center - 1800, center + 1800, 20 * int128(LIQUIDITY), 0));
    }

    function _oscillate(uint256 times) private {
        for (uint256 i; i < times; ++i) {
            actions.swap(key, false, token1.balanceOf(address(this)) / 8, TickMath.getSqrtPriceAtTick(center + 60));
            actions.swap(key, true, token0.balanceOf(address(this)) / 8, TickMath.getSqrtPriceAtTick(center - 60));
        }
        actions.swap(key, false, token1.balanceOf(address(this)) / 8, TickMath.getSqrtPriceAtTick(center));
    }

    function _assertSettlement(bool expectsCuratorEarns, bool expectsHigherTrialFees) private {
        vm.recordLogs();
        vm.prank(KEEPER);
        vault.settle();
        (uint256 price, uint256 trial, uint256 baseline, bool curatorEarns, uint256 payment) = vault.comparison();

        assertEq(curatorEarns, expectsCuratorEarns);
        assertGt(payment, 0);
        assertEq(payment, _min(CAP, curatorEarns ? (trial - baseline) / 5 : (baseline - trial) / 5));
        if (expectsHigherTrialFees) {
            (uint256 benchmarkFees, uint256 trialFees) = _fees(vm.getRecordedLogs(), price);
            assertGt(trialFees, benchmarkFees, "trial collected more trading fees");
            assertLt(trial, baseline);
        }
        uint256 credit = vault.curatorCredit();
        assertEq(credit, curatorEarns ? CAP + payment : CAP - payment);
        if (credit != 0) {
            uint256 beforeBalance = usdc.balanceOf(CURATOR);
            vm.prank(CURATOR);
            vault.claim();
            assertEq(usdc.balanceOf(CURATOR), beforeBalance + credit);
        }
        uint256 beforeTreasury = usdc.balanceOf(TREASURY);
        uint256 treasuryUsdc = vault.wethIs0() ? vault.treasuryCredit1() : vault.treasuryCredit0();
        vm.prank(TREASURY);
        vault.claim();
        assertEq(usdc.balanceOf(TREASURY), beforeTreasury + treasuryUsdc);
        assertEq(_coreLiquidity(center - 600, center + 600, vault.BENCHMARK_SALT()), 0);
        assertEq(_coreLiquidity(center - 300, center + 300, vault.TRIAL_SALT()), 0);
        emit log_named_uint("price in raw USDC", price);
        emit log_named_uint("trial value in raw USDC", trial);
        emit log_named_uint("benchmark value in raw USDC", baseline);
        emit log_named_uint("performance payment in raw USDC", payment);
    }

    function _fees(Vm.Log[] memory logs, uint256 price)
        private
        view
        returns (uint256 benchmarkFees, uint256 trialFees)
    {
        bytes32 feeEvent = keccak256("PositionFees(bytes32,int128,int128)");
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != address(vault) || logs[i].topics[0] != feeEvent) continue;
            (int128 first, int128 second) = abi.decode(logs[i].data, (int128, int128));
            (uint256 inWeth, uint256 inUsdc) =
                vault.wethIs0() ? (uint128(first), uint128(second)) : (uint128(second), uint128(first));
            uint256 fees = inUsdc + inWeth * price / 1 ether;
            if (logs[i].topics[1] == vault.TRIAL_SALT()) trialFees = fees;
            else benchmarkFees = fees;
        }
    }

    function _factoryOf() private view returns (address factory) {
        (bool ok, bytes memory data) = address(refMarket.pool()).staticcall(abi.encodeWithSignature("factory()"));
        require(ok);
        factory = abi.decode(data, (address));
    }

    function _localFactory() private returns (address deployed) {
        string memory json =
            vm.readFile("node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json");
        bytes memory code = vm.parseJsonBytes(json, ".bytecode");
        assembly ("memory-safe") { deployed := create(0, add(code, 32), mload(code)) }
        assertTrue(deployed != address(0));
    }

    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }
}
