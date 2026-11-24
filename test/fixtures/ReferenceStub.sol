// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

contract ReferenceStub {
    address public immutable token0;
    address public immutable token1;
    address public canonical;
    uint32 public timestamp;
    bool public initialized = true;
    bool public broken;
    int56 public tickDelta;
    uint160 public liquidityDelta;

    constructor(address first, address second) {
        token0 = first;
        token1 = second;
        canonical = address(this);
        timestamp = uint32(block.timestamp);
        liquidityDelta = uint160((uint256(60) << 128) / 1e18);
    }

    function getPool(address, address, uint24) external view returns (address) {
        return canonical;
    }

    function setCanonical(address value) external {
        canonical = value;
    }

    function setObservation(
        uint32 timestamp_,
        bool initialized_,
        bool broken_,
        int56 tickDelta_,
        uint160 liquidityDelta_
    ) external {
        timestamp = timestamp_;
        initialized = initialized_;
        broken = broken_;
        tickDelta = tickDelta_;
        liquidityDelta = liquidityDelta_;
    }

    function slot0() external pure returns (uint160, int24, uint16, uint16, uint16, uint8, bool) {
        return (1 << 96, 0, 0, 1, 1, 0, true);
    }

    function observations(uint256) external view returns (uint32, int56, uint160, bool) {
        return (timestamp, 0, 0, initialized);
    }

    function observe(uint32[] calldata) external view returns (int56[] memory ticks, uint160[] memory liquidities) {
        if (broken) revert("OLD");
        ticks = new int56[](2);
        liquidities = new uint160[](2);
        ticks[1] = tickDelta;
        liquidities[1] = liquidityDelta;
    }
}
