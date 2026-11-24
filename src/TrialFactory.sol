// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {RoundVault, IReferencePrice} from "./RoundVault.sol";
import {UniswapReferencePrice} from "./UniswapReferencePrice.sol";
import {WarrantyHook, IWarrantedPositions} from "./WarrantyHook.sol";

/// @notice Creates independent Unichain Sepolia trials using the configured demonstration market.
contract TrialFactory {
    error InvalidCurator();
    error InvalidSalt();

    uint160 public constant REQUIRED_FLAGS = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_ADD_LIQUIDITY_FLAG
        | Hooks.BEFORE_REMOVE_LIQUIDITY_FLAG | Hooks.BEFORE_DONATE_FLAG;
    int24 public constant TICK_SPACING = 60;

    IPoolManager public immutable manager;
    UniswapReferencePrice public immutable referencePrice;
    bytes32 public immutable hookInitCodeHash;
    mapping(address vault => bool) public isTrial;

    event TrialCreated(address indexed treasury, address indexed curator, address vault, address hook, PoolId poolId);

    constructor(IPoolManager manager_, UniswapReferencePrice referencePrice_) {
        manager = manager_;
        referencePrice = referencePrice_;
        hookInitCodeHash =
            keccak256(abi.encodePacked(type(WarrantyHook).creationCode, abi.encode(manager_, address(this))));
    }

    function predictHook(address treasury, uint256 candidate) public view returns (address) {
        bytes32 hash =
            keccak256(abi.encodePacked(bytes1(0xff), address(this), _salt(treasury, candidate), hookInitCodeHash));
        return address(uint160(uint256(hash)));
    }

    function createTrial(address curator, uint256 candidate) external returns (RoundVault round) {
        if (curator == address(0) || curator == msg.sender) revert InvalidCurator();
        address predicted = predictHook(msg.sender, candidate);
        if ((uint160(predicted) & Hooks.ALL_HOOK_MASK) != REQUIRED_FLAGS || predicted.code.length != 0) {
            revert InvalidSalt();
        }

        WarrantyHook hook = new WarrantyHook{salt: _salt(msg.sender, candidate)}(manager, address(this));
        PoolKey memory key = _poolKey(hook);
        (uint160 sqrtPriceX96, int24 tick,,,,,) = referencePrice.pool().slot0();
        int24 center = tick - (tick % TICK_SPACING);
        RoundVault.Terms memory terms = RoundVault.Terms(
            center - 600, center + 600, center - 1440, center + 1440, 5e15, 5e15, 100e6, 2000, 60, 1800
        );

        round = new RoundVault(manager, key, msg.sender, curator, IReferencePrice(address(referencePrice)), terms);
        hook.bind(key, IWarrantedPositions(address(round)));
        manager.initialize(key, sqrtPriceX96);
        isTrial[address(round)] = true;
        emit TrialCreated(msg.sender, curator, address(round), address(hook), round.poolId());
    }

    function sqrtAtTick(int24 tick) external pure returns (uint160) {
        return TickMath.getSqrtPriceAtTick(tick);
    }

    function _poolKey(WarrantyHook hook) private view returns (PoolKey memory) {
        address first = referencePrice.weth();
        address second = referencePrice.usdc();
        if (first > second) (first, second) = (second, first);
        return PoolKey(Currency.wrap(first), Currency.wrap(second), 3000, TICK_SPACING, IHooks(address(hook)));
    }

    function _salt(address treasury, uint256 candidate) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(treasury, candidate));
    }
}
