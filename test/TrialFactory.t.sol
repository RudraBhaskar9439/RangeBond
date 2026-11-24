// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TrialFactory} from "../src/TrialFactory.sol";
import {RoundVault} from "../src/RoundVault.sol";
import {WarrantyHook} from "../src/WarrantyHook.sol";
import {UniswapReferencePrice, IV3ReferenceFactory, IV3ReferencePool} from "../src/UniswapReferencePrice.sol";
import {ReferenceStub} from "./fixtures/ReferenceStub.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";

contract TrialFactoryTest is Test {
    address constant TREASURY = address(0x101);
    address constant CURATOR = address(0x102);

    function testCreatesIndependentPoolAndRegistersRound() public {
        TrialFactory factory = _factory(false);
        uint256 candidate = _candidate(factory);
        address predicted = factory.predictHook(TREASURY, candidate);
        assertTrue(predicted != factory.predictHook(CURATOR, candidate));
        vm.prank(TREASURY);
        RoundVault vault = factory.createTrial(CURATOR, candidate);
        assertTrue(factory.isTrial(address(vault)));
        assertEq(vault.treasury(), TREASURY);
        assertEq(vault.curator(), CURATOR);
        assertEq(address(WarrantyHook(predicted).vault()), address(vault));
        (uint160 price,,,) = StateLibrary.getSlot0(factory.manager(), vault.poolId());
        assertEq(price, 1 << 96);
        assertEq(factory.sqrtAtTick(0), price);
        assertFalse(vault.wethIs0());

        vm.prank(TREASURY);
        vm.expectRevert(TrialFactory.InvalidSalt.selector);
        factory.createTrial(CURATOR, candidate);
    }

    function testOtherCurrencyOrderAndValidation() public {
        TrialFactory factory = _factory(true);
        uint256 candidate = _candidate(factory);
        vm.startPrank(TREASURY);
        vm.expectRevert(TrialFactory.InvalidCurator.selector);
        factory.createTrial(address(0), candidate);
        vm.expectRevert(TrialFactory.InvalidCurator.selector);
        factory.createTrial(TREASURY, candidate);
        uint256 invalid = candidate + 1;
        while (uint160(factory.predictHook(TREASURY, invalid)) & 0x3fff == factory.REQUIRED_FLAGS()) ++invalid;
        vm.expectRevert(TrialFactory.InvalidSalt.selector);
        factory.createTrial(CURATOR, invalid);
        RoundVault vault = factory.createTrial(CURATOR, candidate);
        assertTrue(vault.wethIs0());
    }

    function _factory(bool wethFirst) private returns (TrialFactory) {
        address first = address(0xA0000);
        address second = address(0xB0000);
        DemoToken demoWeth = new DemoToken("WETH", "WETH", 18);
        DemoToken demoUsdc = new DemoToken("USDC", "USDC", 6);
        address weth = wethFirst ? first : second;
        address usdc = wethFirst ? second : first;
        vm.etch(weth, address(demoWeth).code);
        vm.etch(usdc, address(demoUsdc).code);
        ReferenceStub stub = new ReferenceStub(first, second);
        UniswapReferencePrice referencePrice = new UniswapReferencePrice(
            IV3ReferenceFactory(address(stub)), IV3ReferencePool(address(stub)), weth, usdc, 3000, 60, 3600, 1
        );
        return new TrialFactory(new PoolManager(address(this)), referencePrice);
    }

    function _candidate(TrialFactory factory) private view returns (uint256 value) {
        while (uint160(factory.predictHook(TREASURY, value)) & 0x3fff != factory.REQUIRED_FLAGS()) ++value;
    }
}
