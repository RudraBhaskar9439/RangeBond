// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {WarrantyHook} from "../../src/WarrantyHook.sol";

contract HookFactory {
    function mine(IPoolManager manager, address binder) external view returns (bytes32 salt) {
        bytes32 initHash = keccak256(abi.encodePacked(type(WarrantyHook).creationCode, abi.encode(manager, binder)));
        uint160 flags = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_ADD_LIQUIDITY_FLAG
            | Hooks.BEFORE_REMOVE_LIQUIDITY_FLAG | Hooks.BEFORE_DONATE_FLAG;
        for (uint256 i; i < 200_000; ++i) {
            salt = bytes32(i);
            bytes32 hash = keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initHash));
            address candidate = address(uint160(uint256(hash)));
            if (uint160(candidate) & Hooks.ALL_HOOK_MASK == flags && candidate.code.length == 0) return salt;
        }
        revert("salt search exhausted");
    }

    function create(IPoolManager manager, address binder, bytes32 salt) external returns (WarrantyHook) {
        return new WarrantyHook{salt: salt}(manager, binder);
    }
}
