// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IV3ReferencePool} from "../../src/UniswapReferencePrice.sol";
import {DemoToken} from "./DemoToken.sol";

interface ITestV3Factory {
    function createPool(address tokenA, address tokenB, uint24 fee) external returns (address);
}

interface ITestV3Pool is IV3ReferencePool {
    function initialize(uint160 sqrtPriceX96) external;
    function increaseObservationCardinalityNext(uint16 cardinality) external;
    function mint(address to, int24 lower, int24 upper, uint128 liquidity, bytes calldata data)
        external
        returns (uint256, uint256);
    function swap(address to, bool zeroForOne, int256 input, uint160 limit, bytes calldata data)
        external
        returns (int256, int256);
}

/// @dev Demo-only liquidity and trader for the separately seeded reference market.
contract ReferenceMarket {
    ITestV3Pool public immutable pool;

    constructor(ITestV3Factory factory, address first, address second, uint160 sqrtPrice) {
        ITestV3Pool market = ITestV3Pool(factory.createPool(first, second, 3000));
        market.initialize(sqrtPrice);
        market.increaseObservationCardinalityNext(8);
        pool = market;
    }

    function seed(int24 lower, int24 upper, uint128 liquidity) external {
        pool.mint(address(this), lower, upper, liquidity, abi.encode(msg.sender));
    }

    function swap(bool zeroForOne, int256 input, uint160 limit) external {
        pool.swap(msg.sender, zeroForOne, input, limit, abi.encode(msg.sender));
    }

    function uniswapV3MintCallback(uint256 first, uint256 second, bytes calldata data) external {
        _fund(first, second, abi.decode(data, (address)));
    }

    function uniswapV3SwapCallback(int256 first, int256 second, bytes calldata data) external {
        _fund(first > 0 ? uint256(first) : 0, second > 0 ? uint256(second) : 0, abi.decode(data, (address)));
    }

    function _fund(uint256 first, uint256 second, address payer) private {
        require(msg.sender == address(pool));
        if (first != 0) require(DemoToken(pool.token0()).transferFrom(payer, msg.sender, first));
        if (second != 0) require(DemoToken(pool.token1()).transferFrom(payer, msg.sender, second));
    }
}
