// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";
import {MockReference} from "./fixtures/MockReference.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {RoundFixture} from "./fixtures/RoundFixture.sol";

contract FundingAndMoveTest is RoundFixture {
    function testSeedTwoEqualPositionsAndKeepEscrowsSeparate() public {
        _fund();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Ready));
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), SEED);
        assertEq(_coreLiquidity(-600, 600, vault.TRIAL_SALT()), SEED);
        (,,, uint256 benchmark0, uint256 benchmark1) = vault.benchmark();
        (,,, uint256 trial0, uint256 trial1) = vault.trial();
        assertEq(benchmark0, trial0);
        assertEq(benchmark1, trial1);
        assertGt(trial0, 0);
        uint256 usdcIdle = vault.wethIs0() ? benchmark1 + trial1 : benchmark0 + trial0;
        assertEq(usdc.balanceOf(address(vault)), usdcIdle + 2 * CAP);
    }

    function testBondFirstAndOneMoveAfterAnActualTrade() public {
        vm.prank(CURATOR);
        vault.fundBond();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Configured));
        vm.prank(TREASURY);
        vault.fundTreasury(BUDGET, BUDGET);
        actions.swap(key, true, 1e9, 0);
        _move();

        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Live));
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), SEED);
        assertEq(_coreLiquidity(-600, 600, vault.TRIAL_SALT()), 0);
        assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 2 * SEED);
        assertEq(vault.expectedModification(), bytes32(0));

        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.start(-360, 360, SEED);
    }

    function testRollbackAfterBurnRollsBackEntireMove() public {
        _fund();
        uint256 balanceBefore = token0.balanceOf(address(vault));
        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.InsufficientInventory.selector);
        vault.start(-1200, 1200, 100 * SEED);
        assertEq(_coreLiquidity(-600, 600, vault.TRIAL_SALT()), SEED);
        assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), SEED);
        assertEq(token0.balanceOf(address(vault)), balanceBefore);
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Ready));
        _move();
    }

    function testRejectInvalidRangesAndUnauthorizedCalls() public {
        _fund();
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.start(-300, 300, SEED);
        vm.startPrank(CURATOR);
        vm.expectRevert(RoundVault.InvalidMove.selector);
        vault.start(-299, 300, SEED);
        vm.expectRevert(RoundVault.InvalidMove.selector);
        vault.start(-600, 600, SEED);
        vm.expectRevert(RoundVault.InvalidMove.selector);
        vault.start(120, 300, SEED);
        vm.expectRevert(RoundVault.InvalidMove.selector);
        vault.start(-300, 300, 1);
        vm.stopPrank();
    }

    function testTermsRejectInvalidRolesPoolAndTokenUnits() public {
        RoundVault.Terms memory config = _terms();
        vm.expectRevert(RoundVault.InvalidTerms.selector);
        new RoundVault(manager, key, TREASURY, TREASURY, oracle, config);
        vm.expectRevert(RoundVault.InvalidTerms.selector);
        new RoundVault(IPoolManager(address(0x1000)), key, TREASURY, CURATOR, oracle, config);
        MockReference wrongReference = new MockReference(address(weth), address(0x7777), 1);
        vm.expectRevert(RoundVault.InvalidTerms.selector);
        new RoundVault(manager, key, TREASURY, CURATOR, wrongReference, config);

        DemoToken invalidWeth = new DemoToken("Wrong WETH", "WRONG", 8);
        MockReference wrongUnits = new MockReference(address(invalidWeth), address(usdc), 1);
        PoolKey memory wrongKey = key;
        if (address(invalidWeth) < address(usdc)) {
            wrongKey.currency0 = Currency.wrap(address(invalidWeth));
            wrongKey.currency1 = Currency.wrap(address(usdc));
        } else {
            wrongKey.currency0 = Currency.wrap(address(usdc));
            wrongKey.currency1 = Currency.wrap(address(invalidWeth));
        }
        vm.expectRevert(RoundVault.InvalidTerms.selector);
        new RoundVault(manager, wrongKey, TREASURY, CURATOR, wrongUnits, config);
    }

    function testTermsRejectInvalidTicksCapsAndTiming() public {
        RoundVault.Terms memory config = _terms();
        config.originalLower += 1;
        _reject(config);
        config = _terms();
        config.seedLiquidity = 0;
        _reject(config);
        config = _terms();
        config.minTrialLiquidity = 0;
        _reject(config);
        config = _terms();
        config.shareBps = 10_001;
        _reject(config);
        config = _terms();
        config.cap = 0;
        _reject(config);
        config = _terms();
        config.duration = 0;
        _reject(config);
        config = _terms();
        config.grace = 0;
        _reject(config);
    }

    function testCannotFundOutsideTheOriginalRange() public {
        vault = _createRound(oracle, _terms(), TickMath.getSqrtPriceAtTick(600));
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.InvalidBudget.selector);
        vault.fundTreasury(BUDGET, BUDGET);
    }

    function testRejectedAllowanceRestoresFundingAndPermitRetry() public {
        vm.startPrank(TREASURY);
        token1.approve(address(vault), 0);
        uint256 beforeBalance = token0.balanceOf(TREASURY);
        vm.expectRevert();
        vault.fundTreasury(BUDGET, BUDGET);
        assertEq(token0.balanceOf(TREASURY), beforeBalance);
        assertFalse(vault.treasuryFunded());
        token1.approve(address(vault), type(uint256).max);
        vault.fundTreasury(BUDGET, BUDGET);
        vm.stopPrank();
        vm.prank(CURATOR);
        vault.fundBond();
        assertEq(uint8(vault.phase()), uint8(RoundVault.Phase.Ready));
    }

    function _reject(RoundVault.Terms memory config) private {
        vm.expectRevert(RoundVault.InvalidTerms.selector);
        new RoundVault(manager, key, TREASURY, CURATOR, oracle, config);
    }

    function testFundingGuardsAndDirectCallback() public {
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.unlockCallback("");
        vm.prank(address(manager));
        vm.expectRevert(RoundVault.NoPendingOperation.selector);
        vault.unlockCallback("");
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.fundTreasury(BUDGET, BUDGET);
        vm.expectRevert(RoundVault.Unauthorized.selector);
        vault.fundBond();
        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.InvalidPhase.selector);
        vault.start(-300, 300, SEED);
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.InvalidBudget.selector);
        vault.fundTreasury(0, BUDGET);
        _fund();
        vm.prank(TREASURY);
        vm.expectRevert(RoundVault.AlreadyFunded.selector);
        vault.fundTreasury(BUDGET, BUDGET);
        vm.prank(CURATOR);
        vm.expectRevert(RoundVault.AlreadyFunded.selector);
        vault.fundBond();
    }
}
