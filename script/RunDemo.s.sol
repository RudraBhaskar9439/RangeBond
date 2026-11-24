// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {console2} from "forge-std/Script.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {DemoConfig, DemoCurator} from "./DeployDemo.s.sol";
import {PoolActions} from "../test/fixtures/PoolActions.sol";
import {ReferenceMarket} from "../test/fixtures/ReferenceMarket.sol";

contract RunDemo is DemoConfig {
    function trade(bool losing) external {
        require(block.chainid == 1301, "Unichain Sepolia only");
        address sender = vm.envAddress("DEMO_SENDER");
        RoundVault round = RoundVault(vm.envAddress("ROUND"));
        require(round.treasury() == sender, "wrong demo wallet");
        PoolActions actions = PoolActions(vm.envAddress("POOL_ACTIONS"));
        ReferenceMarket refMarket = ReferenceMarket(vm.envAddress("REFERENCE_MARKET"));
        PoolKey memory key = _key(round);
        bool wethIs0 = round.wethIs0();
        int24 center = wethIs0 ? int24(-200280) : int24(200280);
        uint256 firstInput = wethIs0 ? 100 ether : 200_000e6;
        uint256 secondInput = wethIs0 ? 200_000e6 : 100 ether;

        vm.startBroadcast(sender);
        DemoCurator(round.curator()).move(round, center - 300, center + 300, 2 * L);
        uint256 iterations = losing ? 2 : 8;
        for (uint256 i; i < iterations; ++i) {
            actions.swap(key, false, secondInput, TickMath.getSqrtPriceAtTick(center + 60));
            actions.swap(key, true, firstInput, TickMath.getSqrtPriceAtTick(center - 60));
        }
        actions.swap(key, false, secondInput, TickMath.getSqrtPriceAtTick(center));
        if (losing) {
            uint160 limit = TickMath.getSqrtPriceAtTick(center + 540);
            actions.swap(key, false, secondInput, limit);
            refMarket.swap(false, int256(secondInput), limit);
        }
        vm.stopBroadcast();
        console2.log("Maturity", round.maturity());
        console2.log("Settlement deadline", round.settlementDeadline());
    }

    function settleAndClaim(bool losing) external {
        require(block.chainid == 1301, "Unichain Sepolia only");
        address sender = vm.envAddress("DEMO_SENDER");
        RoundVault round = RoundVault(vm.envAddress("ROUND"));
        require(round.treasury() == sender, "wrong demo wallet");

        vm.startBroadcast(sender);
        round.settle();
        (, uint256 trial, uint256 benchmark, bool earns, uint256 payment) = round.comparison();
        require(payment != 0 && earns != losing, "unexpected demo outcome");
        round.claim();
        if (round.curatorCredit() != 0) DemoCurator(round.curator()).claim(round);
        vm.stopBroadcast();

        console2.log("Trial value in raw USDC", trial);
        console2.log("Benchmark value in raw USDC", benchmark);
        console2.log("Payment in raw USDC", payment);
        console2.log("Curator earned", earns);
    }
}
