// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {DemoToken} from "./DemoToken.sol";

contract PoolActions is IUnlockCallback {
    IPoolManager public immutable manager;

    constructor(IPoolManager manager_) {
        manager = manager_;
    }

    function modify(PoolKey memory key, IPoolManager.ModifyLiquidityParams memory params)
        external
        returns (BalanceDelta)
    {
        return abi.decode(manager.unlock(abi.encode(uint8(0), msg.sender, key, abi.encode(params))), (BalanceDelta));
    }

    function swap(PoolKey memory key, bool zeroForOne, uint256 input, uint160 limit) external returns (BalanceDelta) {
        if (limit == 0) limit = zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1;
        IPoolManager.SwapParams memory params = IPoolManager.SwapParams(zeroForOne, -int256(input), limit);
        return abi.decode(manager.unlock(abi.encode(uint8(1), msg.sender, key, abi.encode(params))), (BalanceDelta));
    }

    function donate(PoolKey memory key) external {
        manager.unlock(abi.encode(uint8(2), msg.sender, key, bytes("")));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(manager));
        (uint8 op, address payer, PoolKey memory key, bytes memory payload) =
            abi.decode(data, (uint8, address, PoolKey, bytes));
        BalanceDelta delta;
        if (op == 0) {
            (delta,) = manager.modifyLiquidity(key, abi.decode(payload, (IPoolManager.ModifyLiquidityParams)), "");
        } else if (op == 1) {
            delta = manager.swap(key, abi.decode(payload, (IPoolManager.SwapParams)), "");
        } else {
            delta = manager.donate(key, 1, 1, "");
        }
        _settle(key.currency0, payer, delta.amount0());
        _settle(key.currency1, payer, delta.amount1());
        return abi.encode(delta);
    }

    function _settle(Currency currency, address payer, int128 delta) internal {
        if (delta > 0) manager.take(currency, payer, uint128(delta));
        if (delta < 0) {
            manager.sync(currency);
            DemoToken(Currency.unwrap(currency)).transferFrom(payer, address(manager), uint256(-int256(delta)));
            manager.settle();
        }
    }
}
