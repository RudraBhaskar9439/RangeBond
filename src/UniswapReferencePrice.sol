// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IReferencePrice} from "./RoundVault.sol";

interface IV3ReferenceFactory {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address);
}

interface IV3ReferencePool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
    function observations(uint256 index) external view returns (uint32, int56, uint160, bool);
    function observe(uint32[] calldata secondsAgos) external view returns (int56[] memory, uint160[] memory);
}

/// @notice Quotes one WETH in raw USDC units using a separately configured Uniswap v3 pool.
contract UniswapReferencePrice is IReferencePrice {
    error InvalidReference();
    error StaleReference();
    error InvalidObservation();
    error InsufficientReferenceLiquidity();
    error ZeroQuote();

    address public immutable weth;
    address public immutable usdc;
    IV3ReferencePool public immutable pool;
    uint32 public immutable window;
    uint32 public immutable maxAge;
    uint128 public immutable minHarmonicLiquidity;
    bool private immutable wethIs0;

    constructor(
        IV3ReferenceFactory factory,
        IV3ReferencePool pool_,
        address weth_,
        address usdc_,
        uint24 fee,
        uint32 window_,
        uint32 maxAge_,
        uint128 minHarmonicLiquidity_
    ) {
        if (
            weth_ == address(0) || usdc_ == address(0) || weth_ == usdc_ || address(pool_) == address(0) || window_ == 0
                || maxAge_ == 0 || minHarmonicLiquidity_ == 0
        ) revert InvalidReference();
        if (factory.getPool(weth_, usdc_, fee) != address(pool_)) revert InvalidReference();
        address first = pool_.token0();
        address second = pool_.token1();
        bool direct = first == weth_;
        if (direct ? second != usdc_ : first != usdc_ || second != weth_) revert InvalidReference();

        weth = weth_;
        usdc = usdc_;
        pool = pool_;
        window = window_;
        maxAge = maxAge_;
        minHarmonicLiquidity = minHarmonicLiquidity_;
        wethIs0 = direct;
    }

    function quote() external view returns (uint256 usdcPerWeth) {
        (,, uint16 index,,,,) = pool.slot0();
        (uint32 timestamp,,, bool initialized) = pool.observations(index);
        uint32 age;
        unchecked {
            age = uint32(block.timestamp) - timestamp;
        }
        if (!initialized || age > maxAge) revert StaleReference();

        uint160 sqrtPriceX96 = TickMath.getSqrtPriceAtTick(_consult());
        usdcPerWeth = _quoteAtRatio(sqrtPriceX96);
        if (usdcPerWeth == 0) revert ZeroQuote();
    }

    function _consult() private view returns (int24 meanTick) {
        uint32[] memory secondsAgos = new uint32[](2);
        secondsAgos[0] = window;
        try pool.observe(secondsAgos) returns (int56[] memory ticks, uint160[] memory liquidity) {
            int56 tickDelta;
            uint160 liquidityDelta;
            unchecked {
                tickDelta = ticks[1] - ticks[0];
                liquidityDelta = liquidity[1] - liquidity[0];
            }

            if (liquidityDelta == 0) revert InvalidObservation();
            uint256 harmonicLiquidity = uint256(window) * type(uint160).max / (uint256(liquidityDelta) << 32);
            if (harmonicLiquidity < minHarmonicLiquidity) revert InsufficientReferenceLiquidity();
            int56 period = int56(uint56(window));
            int56 rounded = tickDelta / period;
            if (tickDelta < 0 && tickDelta % period != 0) --rounded;
            if (rounded < TickMath.MIN_TICK || rounded > TickMath.MAX_TICK) revert InvalidObservation();
            meanTick = int24(rounded);
        } catch {
            revert InvalidObservation();
        }
    }

    function _quoteAtRatio(uint160 sqrtPriceX96) private view returns (uint256) {
        if (sqrtPriceX96 <= type(uint128).max) {
            uint256 ratioX192 = uint256(sqrtPriceX96) * sqrtPriceX96;
            return
                wethIs0 ? FullMath.mulDiv(ratioX192, 1 ether, 1 << 192) : FullMath.mulDiv(1 << 192, 1 ether, ratioX192);
        }
        uint256 ratioX128 = FullMath.mulDiv(sqrtPriceX96, sqrtPriceX96, 1 << 64);
        return wethIs0 ? FullMath.mulDiv(ratioX128, 1 ether, 1 << 128) : FullMath.mulDiv(1 << 128, 1 ether, ratioX128);
    }
}
