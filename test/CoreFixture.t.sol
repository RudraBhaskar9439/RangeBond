// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";

import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";
import {PoolActions} from "./fixtures/PoolActions.sol";

contract CoreFixtureTest is Test {
    function testRealPoolMintsTradesAndReturnsTokens() public {
        PoolManager manager = new PoolManager(address(this));
        DemoToken a = new DemoToken("A", "A", 18);
        DemoToken b = new DemoToken("B", "B", 18);
        (DemoToken token0, DemoToken token1) = address(a) < address(b) ? (a, b) : (b, a);
        PoolKey memory key =
            PoolKey(Currency.wrap(address(token0)), Currency.wrap(address(token1)), 3000, 60, IHooks(address(0)));
        manager.initialize(key, 1 << 96);
        PoolActions actions = new PoolActions(manager);
        token0.mint(address(this), 10 ether);
        token1.mint(address(this), 10 ether);
        token0.approve(address(actions), type(uint256).max);
        token1.approve(address(actions), type(uint256).max);

        BalanceDelta opened = actions.modify(key, IPoolManager.ModifyLiquidityParams(-600, 600, 10 ether, 0));
        assertLt(opened.amount0(), 0);
        assertLt(opened.amount1(), 0);

        BalanceDelta trade = actions.swap(key, true, 0.01 ether, 0);
        assertEq(trade.amount0(), -0.01 ether);
        assertGt(trade.amount1(), 0);
        assertLt(trade.amount1(), 0.01 ether);

        uint256 before0 = token0.balanceOf(address(this));
        uint256 before1 = token1.balanceOf(address(this));
        BalanceDelta closed = actions.modify(key, IPoolManager.ModifyLiquidityParams(-600, 600, -10 ether, 0));
        assertEq(token0.balanceOf(address(this)) - before0, uint128(closed.amount0()));
        assertEq(token1.balanceOf(address(this)) - before1, uint128(closed.amount1()));
        assertGt(closed.amount0(), -opened.amount0());
        assertLt(closed.amount1(), -opened.amount1());
    }
}
