// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";

interface IWarrantedPositions {
    function expectedModification() external view returns (bytes32);
}

/// @notice Protects positions owned by the bound vault while retaining normal public LP and swap access.
contract WarrantyHook {
    error Unauthorized();
    error InvalidBinding();
    error AlreadyBound();
    error WrongPool();
    error PositionProtected();
    error DonationsDisabled();
    error InvalidHookAddress();

    uint160 public constant FLAGS = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_ADD_LIQUIDITY_FLAG
        | Hooks.BEFORE_REMOVE_LIQUIDITY_FLAG | Hooks.BEFORE_DONATE_FLAG;

    IPoolManager public immutable manager;
    address public immutable binder;
    IWarrantedPositions public vault;
    PoolId public poolId;

    constructor(IPoolManager manager_, address binder_) {
        if (uint160(address(this)) & Hooks.ALL_HOOK_MASK != FLAGS) revert InvalidHookAddress();
        manager = manager_;
        binder = binder_;
    }

    modifier onlyManager() {
        if (msg.sender != address(manager)) revert Unauthorized();
        _;
    }

    function bind(PoolKey calldata key, IWarrantedPositions vault_) external {
        if (msg.sender != binder) revert Unauthorized();
        if (address(vault) != address(0)) revert AlreadyBound();
        if (address(key.hooks) != address(this) || Currency.unwrap(key.currency0) == address(0)) {
            revert InvalidBinding();
        }
        if (address(vault_).code.length == 0) revert InvalidBinding();
        vault = vault_;
        poolId = key.toId();
    }

    function beforeInitialize(address sender, PoolKey calldata key, uint160)
        external
        view
        onlyManager
        returns (bytes4)
    {
        _checkPool(key);
        if (sender != binder) revert Unauthorized();
        return IHooks.beforeInitialize.selector;
    }

    function beforeAddLiquidity(
        address sender,
        PoolKey calldata key,
        IPoolManager.ModifyLiquidityParams calldata params,
        bytes calldata
    ) external view onlyManager returns (bytes4) {
        _checkModification(sender, key, params);
        return IHooks.beforeAddLiquidity.selector;
    }

    function beforeRemoveLiquidity(
        address sender,
        PoolKey calldata key,
        IPoolManager.ModifyLiquidityParams calldata params,
        bytes calldata
    ) external view onlyManager returns (bytes4) {
        _checkModification(sender, key, params);
        return IHooks.beforeRemoveLiquidity.selector;
    }

    function beforeDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        external
        view
        onlyManager
        returns (bytes4)
    {
        revert DonationsDisabled();
    }

    function _checkModification(
        address sender,
        PoolKey calldata key,
        IPoolManager.ModifyLiquidityParams calldata params
    ) private view {
        _checkPool(key);
        if (sender == address(vault) && vault.expectedModification() != keccak256(abi.encode(params))) {
            revert PositionProtected();
        }
    }

    function _checkPool(PoolKey calldata key) private view {
        if (PoolId.unwrap(key.toId()) != PoolId.unwrap(poolId)) revert WrongPool();
    }
}
