// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {RoundFixture} from "./fixtures/RoundFixture.sol";
import {PoolActions} from "./fixtures/PoolActions.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";
import {MockReference} from "./fixtures/MockReference.sol";

contract RoundHandler is Test {
    RoundVault public immutable round;
    PoolActions private immutable exchange;
    MockReference private immutable oracle;
    PoolKey private key;
    uint128 private immutable budget;
    uint128 private immutable seed;
    uint24 private actionsDuringRound;
    uint256 public moves;
    uint256 public closes;

    constructor(
        RoundVault round_,
        PoolActions exchange_,
        MockReference oracle_,
        PoolKey memory key_,
        uint128 budget_,
        uint128 seed_
    ) {
        round = round_;
        exchange = exchange_;
        oracle = oracle_;
        key = key_;
        budget = budget_;
        seed = seed_;
        DemoToken token0 = DemoToken(address(round_.token0()));
        DemoToken token1 = DemoToken(address(round_.token1()));
        token0.mint(address(this), 1e12);
        token1.mint(address(this), 1e12);
        token0.approve(address(exchange_), type(uint256).max);
        token1.approve(address(exchange_), type(uint256).max);
    }

    function step(uint256 random) external {
        RoundVault.Phase current = round.phase();
        if (current == RoundVault.Phase.Configured) {
            if (round.treasuryFunded() || (!round.bondFunded() && random % 2 == 0)) {
                vm.prank(round.curator());
                round.fundBond();
            } else {
                vm.prank(round.treasury());
                round.fundTreasury(budget, budget);
            }
        } else if (current == RoundVault.Phase.Ready) {
            vm.prank(round.curator());
            round.start(-300, 300, 2 * seed);
            ++moves;
        } else if (current == RoundVault.Phase.Live) {
            _live(random);
        } else {
            if (round.curatorCredit() != 0 && random % 2 == 0) {
                vm.prank(round.curator());
                round.claim();
            } else if (round.treasuryCredit0() != 0 || round.treasuryCredit1() != 0) {
                vm.prank(round.treasury());
                round.claim();
            }
        }
    }

    function _live(uint256 random) private {
        if (actionsDuringRound < 3) {
            ++actionsDuringRound;
            bool zeroForOne = random % 2 == 0;
            (uint160 current,,,) = StateLibrary.getSlot0(round.manager(), key.toId());
            uint160 limit = TickMath.getSqrtPriceAtTick(zeroForOne ? int24(-60) : int24(60));
            if (zeroForOne ? current > limit : current < limit) exchange.swap(key, zeroForOne, 1e8, limit);
            return;
        }
        if (random % 3 == 0) {
            vm.warp(round.settlementDeadline());
            round.expire();
        } else {
            vm.warp(round.maturity());
            oracle.set(9e17 + random % 2e17, false);
            round.settle();
        }
        ++closes;
    }
}

contract RoundInvariantTest is RoundFixture {
    RoundHandler private handler;

    function setUp() public override {
        super.setUp();
        handler = new RoundHandler(vault, actions, oracle, key, BUDGET, SEED);
        bytes4[] memory selectors = new bytes4[](1);
        selectors[0] = RoundHandler.step.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector(address(handler), selectors));
    }

    function invariantEscrowsAreSolventAndCloseAtMostOnce() public view {
        assertLe(handler.moves(), 1);
        assertLe(handler.closes(), 1);
        RoundVault.Phase current = vault.phase();
        if (current == RoundVault.Phase.Live) {
            assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), SEED);
            assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 2 * SEED);
            (,,, uint256 first, uint256 second) = vault.benchmark();
            (,,, uint256 trial0, uint256 trial1) = vault.trial();
            assertEq(token0.balanceOf(address(vault)), first + trial0 + (vault.wethIs0() ? 0 : 2 * CAP));
            assertEq(token1.balanceOf(address(vault)), second + trial1 + (vault.wethIs0() ? 2 * CAP : 0));
        } else if (current == RoundVault.Phase.Settled || current == RoundVault.Phase.Expired) {
            assertEq(_coreLiquidity(-600, 600, vault.BENCHMARK_SALT()), 0);
            assertEq(_coreLiquidity(-300, 300, vault.TRIAL_SALT()), 0);
            (,,,, uint256 payment) = vault.comparison();
            assertLe(payment, CAP);
            assertEq(
                token0.balanceOf(address(vault)),
                vault.treasuryCredit0() + (vault.wethIs0() ? 0 : vault.curatorCredit())
            );
            assertEq(
                token1.balanceOf(address(vault)),
                vault.treasuryCredit1() + (vault.wethIs0() ? vault.curatorCredit() : 0)
            );
        }
    }

    function afterInvariant() public view {
        assertEq(handler.moves(), 1, "sequence must reach live");
        assertEq(handler.closes(), 1, "sequence must reach a terminal state");
    }
}
