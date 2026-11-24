// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IReferencePrice} from "../../src/RoundVault.sol";

contract MockReference is IReferencePrice {
    error Unavailable();
    address public immutable weth;
    address public immutable usdc;
    uint256 private price;
    bool private unavailable;

    constructor(address weth_, address usdc_, uint256 price_) {
        weth = weth_;
        usdc = usdc_;
        price = price_;
    }

    function set(uint256 price_, bool unavailable_) external {
        price = price_;
        unavailable = unavailable_;
    }

    function quote() external view returns (uint256) {
        if (unavailable) revert Unavailable();
        return price;
    }
}
