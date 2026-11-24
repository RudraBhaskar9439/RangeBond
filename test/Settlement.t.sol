// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {MockReference} from "./fixtures/MockReference.sol";
import {RoundFixture} from "./fixtures/RoundFixture.sol";

contract SettlementTest is RoundFixture {
    function testCuratorEarnsOnNarrowRangeWithMoreFeesAndLittlePriceMovement() public {
        _fund();
        _move();
        _swapsAroundStart();
        oracle.set(1 ether, false);
        _closeAndCheck(true);
    }

    function testCuratorPaysWhenBenchmarkFinishesAhead() public {
        _fund();
        _move();
        actions.swap(key, false, 5e11, TickMath.getSqrtPriceAtTick(420));
        oracle.set(vault.wethIs0() ? 1.12 ether : 0.9 ether, false);
        _closeAndCheck(false);
    }

    function testNearTieRoundsPaymentDownToZero() public {
        _fund();
        _move();
        oracle.set(1 ether, false);
        vm.warp(vault.maturity());
        vault.settle();
        (,,,, uint256 payment) = vault.comparison();
        assertEq(payment, 0);
        assertEq(vault.curatorCredit(), CAP);
    }

    function testBadReferenceLeavesBothPositionsThenRecovers() public {
        _fund();
        _move();
        vm.warp(vault.maturity());
        oracle.set(0, true);
        vm.expectRevert(MockReference.Unavailable.selector);
        vault.settle();
        assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 2 * SEED);
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), SEED);
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Live));
        oracle.set(0, false);
        vm.expectRevert(RoundVault.InvalidQuote.selector);
        vault.settle();

        oracle.set(1 ether, false);
        vm.warp(vault.settlementDeadline() - 1);
        vault.settle();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Settled));
    }

    function testPermissionlessExpiryAndClaims() public {
        _fund();
        _move();
        vm.warp(vault.maturity() - 1);
        vm.expectRevert(RoundVault.OutsideSettlementWindow.selector);
        vault.settle();
        vm.expectRevert(RoundVault.OutsideSettlementWindow.selector);
        vault.expire();

        vm.warp(vault.settlementDeadline());
        vm.expectRevert(RoundVault.OutsideSettlementWindow.selector);
        vault.settle();
        vm.prank(KEEPER);
        vault.expire();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Expired));
        assertEq(vault.curatorCredit(), CAP);
        assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 0);
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), 0);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.expire();
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.settle();

        _verifyClaims();
    }

    function testPreStartCanCancelBondOnlyAndOtherActorCannotClaimIt() public {
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.cancel();
        vm.prank(CURATOR);
        vault.fundBond();
        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.NoCredit.selector);
        vault.claim();
        vm.prank(TREASURY);
        vault.cancel();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Cancelled));
        assertEq(vault.curatorCredit(), CAP);
        assertEq(vault.treasuryCredit0(), 0);
        assertEq(vault.treasuryCredit1(), 0);
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.claim();
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.NoCredit.selector);
        vault.claim();

        vm.prank(CURATOR);
        vault.claim();
        assertEq(usdc.balanceOf(CURATOR), CAP);
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.fundTreasury(BUDGET, BUDGET);
    }

    function testPreStartCanCancelSeededPositionsWithFees() public {
        _fund();
        actions.swap(key, true, 1e9, 0);
        vm.prank(TREASURY);
        vault.cancel();
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), 0);
        assertEq(_coreLiquidity(-600, 600, vault.TRIAL_SALT()), 0);
        assertEq(vault.curatorCredit(), CAP);
        assertGt(vault.treasuryCredit0(), 2 * BUDGET);
        _verifyClaims();
    }

    function testCancelEmptyThenFundingUnavailable() public {
        vm.prank(TREASURY);
        vault.cancel();
        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.fundBond();
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.cancel();
    }

    function testLiveRejectsCancellationAndRevertsFailedClaimWithoutLosingCredit() public {
        _fund();
        _move();
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.cancel();
        vm.warp(vault.settlementDeadline());
        vault.expire();

        uint256 owed = vault.curatorCredit();
        usdc.setTransfersDisabled(true);
        vm.prank(CURATOR);
        vm.expectRevert();
        vault.claim();
        assertEq(vault.curatorCredit(), owed);
        usdc.setTransfersDisabled(false);
        _verifyClaims();
    }

    function _swapsAroundStart() private {
        for (uint256 i; i < 10; ++i) {
            actions.swap(key, false, 2e10, TickMath.getSqrtPriceAtTick(60));
            actions.swap(key, true, 2e10, TickMath.getSqrtPriceAtTick(-60));
        }
    }

    function _closeAndCheck(bool expectedEarns) private {
        vm.warp(vault.maturity());
        vm.prank(KEEPER);
        vault.settle();
        (uint256 price, uint256 trialValue, uint256 benchmarkValue, bool curatorEarns, uint256 payment) =
            vault.comparison();
        assertTrue(price != 0);
        assertEq(curatorEarns, expectedEarns, "settlement direction");
        assertGt(payment, 0);
        uint256 gap = trialValue > benchmarkValue ? trialValue - benchmarkValue : benchmarkValue - trialValue;
        assertEq(payment, gap / 5 < CAP ? gap / 5 : CAP);
        assertEq(vault.curatorCredit(), curatorEarns ? CAP + payment : CAP - payment);
        assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 0);
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), 0);
        _verifyClaims();
    }

    function _verifyClaims() private {
        uint256 curatorBefore = usdc.balanceOf(CURATOR);
        uint256 expectedCurator = vault.curatorCredit();
        uint256 treasuryBefore0 = token0.balanceOf(TREASURY);
        uint256 treasuryBefore1 = token1.balanceOf(TREASURY);
        uint256 expectedTreasury0 = vault.treasuryCredit0();
        uint256 expectedTreasury1 = vault.treasuryCredit1();

        vm.prank(CURATOR);
        if (expectedCurator == 0) vm.expectRevert(RoundVault.NoCredit.selector);
        vault.claim();
        assertEq(usdc.balanceOf(CURATOR) - curatorBefore, expectedCurator);
        vm.prank(TREASURY);
        vault.claim();
        assertEq(token0.balanceOf(TREASURY) - treasuryBefore0, expectedTreasury0);
        assertEq(token1.balanceOf(TREASURY) - treasuryBefore1, expectedTreasury1);
        assertEq(token0.balanceOf(address(vault)), 0);
        assertEq(token1.balanceOf(address(vault)), 0);

        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.NoCredit.selector);
        vault.claim();
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.NoCredit.selector);
        vault.claim();
    }
}
