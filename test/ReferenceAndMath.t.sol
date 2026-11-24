// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {UniswapReferencePrice, IV3ReferenceFactory, IV3ReferencePool} from "../src/UniswapReferencePrice.sol";
import {SettlementMath} from "../src/SettlementMath.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";
import {ReferenceMarket, ITestV3Factory} from "./fixtures/ReferenceMarket.sol";
import {ReferenceStub} from "./fixtures/ReferenceStub.sol";

contract ReferenceAndMathTest is Test {
    address internal constant WETH = address(0x0001);
    address internal constant USDC = address(0x0002);

    function testRealV3Observations() public {
        vm.warp(1_000_000);
        address factory = _factory();
        DemoToken weth = new DemoToken("WETH", "WETH", 18);
        DemoToken usdc = new DemoToken("USDC", "USDC", 6);
        ReferenceMarket market = new ReferenceMarket(ITestV3Factory(factory), address(weth), address(usdc), 1 << 96);
        weth.mint(address(this), 100 ether);
        usdc.mint(address(this), 100 ether);
        weth.approve(address(market), type(uint256).max);
        usdc.approve(address(market), type(uint256).max);
        market.seed(-1200, 1200, 100 ether);
        UniswapReferencePrice ref = new UniswapReferencePrice(
            IV3ReferenceFactory(factory), market.pool(), address(weth), address(usdc), 3000, 60, 120, 1 ether
        );
        vm.expectRevert(UniswapReferencePrice.InvalidObservation.selector);
        ref.quote();
        vm.warp(block.timestamp + 60);
        market.swap(true, 1 ether, TickMath.getSqrtPriceAtTick(-60));
        assertEq(ref.quote(), 1 ether);
    }

    function testPriceValidationAndBothAssetOrders() public {
        vm.warp(1_000);
        ReferenceStub direct = new ReferenceStub(WETH, USDC);
        ReferenceStub inverse = new ReferenceStub(USDC, WETH);
        UniswapReferencePrice a = _reference(direct);
        UniswapReferencePrice b = _reference(inverse);
        uint160 liquidityDelta = direct.liquidityDelta();
        direct.setObservation(1_000, true, false, -1, liquidityDelta);
        inverse.setObservation(1_000, true, false, -1, liquidityDelta);
        assertApproxEqAbs(a.quote(), 999_900_009_999_000_099, 1);
        assertApproxEqAbs(b.quote(), 1_000_100_000_000_000_000, 1);

        direct.setObservation(1_000, false, false, 0, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.StaleReference.selector);
        a.quote();
        direct.setObservation(800, true, false, 0, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.StaleReference.selector);
        a.quote();
        direct.setObservation(1_000, true, true, 0, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.InvalidObservation.selector);
        a.quote();
        direct.setObservation(1_000, true, false, 0, 0);
        vm.expectRevert(UniswapReferencePrice.InvalidObservation.selector);
        a.quote();
        direct.setObservation(1_000, true, false, 0, type(uint160).max);
        vm.expectRevert(UniswapReferencePrice.InsufficientReferenceLiquidity.selector);
        a.quote();
    }

    function testExtremeRatiosAndInvalidMeanTick() public {
        ReferenceStub direct = new ReferenceStub(WETH, USDC);
        ReferenceStub inverse = new ReferenceStub(USDC, WETH);
        UniswapReferencePrice a = _reference(direct);
        UniswapReferencePrice b = _reference(inverse);
        uint160 liquidityDelta = direct.liquidityDelta();
        direct.setObservation(uint32(block.timestamp), true, false, 60 * 500_000, liquidityDelta);
        assertGt(a.quote(), 1e38);
        inverse.setObservation(uint32(block.timestamp), true, false, 60 * 500_000, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.ZeroQuote.selector);
        b.quote();
        direct.setObservation(uint32(block.timestamp), true, false, 60 * -500_000, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.ZeroQuote.selector);
        a.quote();
        direct.setObservation(uint32(block.timestamp), true, false, 60 * 900_000, liquidityDelta);
        vm.expectRevert(UniswapReferencePrice.InvalidObservation.selector);
        a.quote();
    }

    function testRejectUnboundAndMismatchedReferences() public {
        ReferenceStub wrong = new ReferenceStub(WETH, address(9));
        vm.expectRevert(UniswapReferencePrice.InvalidReference.selector);
        _reference(wrong);
        wrong.setCanonical(address(15));
        vm.expectRevert(UniswapReferencePrice.InvalidReference.selector);
        _reference(wrong);
        vm.expectRevert(UniswapReferencePrice.InvalidReference.selector);
        new UniswapReferencePrice(
            IV3ReferenceFactory(address(wrong)), IV3ReferencePool(address(wrong)), WETH, USDC, 3000, 0, 60, 1
        );
    }

    function testGoldenPayoutVectorsAndDecimalRounding() public pure {
        assertEq(SettlementMath.value(1.5 ether, 10e6, 2_000e6), 3_010e6);
        assertEq(SettlementMath.value(1, 1, 2_000e6), 1);
        _assertSplit(10_080e6, 10_000e6, true, 16e6);
        _assertSplit(9_920e6, 10_000e6, false, 16e6);
        _assertSplit(10_000e6, 10_000e6, false, 0);
        _assertSplit(10_500e6, 10_000e6, true, 100e6);
        _assertSplit(9_500e6, 10_000e6, false, 100e6);
        _assertSplit(10_600e6, 10_000e6, true, 100e6);
        _assertSplit(9_400e6, 10_000e6, false, 100e6);
    }

    function testFuzzSymmetricPaymentBound(uint128 trial, uint128 benchmark, uint128 cap, uint16 share) public pure {
        uint16 bps = share % 10_001;
        (bool earns, uint256 payment) = SettlementMath.split(trial, benchmark, bps, cap);
        (bool reverseEarns, uint256 reverse) = SettlementMath.split(benchmark, trial, bps, cap);
        uint256 gap = trial > benchmark ? uint256(trial) - benchmark : uint256(benchmark) - trial;
        uint256 expected = gap * bps / 10_000;
        assertEq(payment, expected < cap ? expected : cap);
        assertEq(payment, reverse);
        if (trial != benchmark) assertTrue(earns != reverseEarns);
        (, uint256 shifted) = SettlementMath.split(uint256(trial) + 1e12, uint256(benchmark) + 1e12, bps, cap);
        assertEq(payment, shifted);
    }

    function _reference(ReferenceStub stub) private returns (UniswapReferencePrice) {
        return new UniswapReferencePrice(
            IV3ReferenceFactory(address(stub)), IV3ReferencePool(address(stub)), WETH, USDC, 3000, 60, 120, 1
        );
    }

    function _assertSplit(uint256 trial, uint256 benchmark, bool result, uint256 amount) private pure {
        (bool earns, uint256 payment) = SettlementMath.split(trial, benchmark, 2_000, 100e6);
        assertEq(earns, result);
        assertEq(payment, amount);
    }

    function _factory() private returns (address deployed) {
        string memory json =
            vm.readFile("node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json");
        bytes memory code = vm.parseJsonBytes(json, ".bytecode");
        assembly ("memory-safe") { deployed := create(0, add(code, 32), mload(code)) }
        assertTrue(deployed != address(0));
    }
}
