// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";

library SettlementMath {
    function value(uint256 weth, uint256 usdc, uint256 usdcPerWeth) internal pure returns (uint256) {
        return usdc + FullMath.mulDiv(weth, usdcPerWeth, 1 ether);
    }

    function split(uint256 trial, uint256 benchmark, uint16 shareBps, uint128 cap)
        internal
        pure
        returns (bool curatorEarns, uint256 payment)
    {
        curatorEarns = trial > benchmark;
        uint256 gap = curatorEarns ? trial - benchmark : benchmark - trial;
        uint256 uncapped = FullMath.mulDiv(gap, shareBps, 10_000);
        payment = uncapped > cap ? cap : uncapped;
    }
}
