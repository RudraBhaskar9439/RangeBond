// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {WarrantyHook, IWarrantedPositions} from "../src/WarrantyHook.sol";
import {HookFactory} from "./fixtures/HookFactory.sol";
import {PoolActions} from "./fixtures/PoolActions.sol";
import {DemoToken} from "./fixtures/DemoToken.sol";

contract PositionOwnerHarness is PoolActions {
    bytes32 public expectedModification;
    constructor(IPoolManager manager_) PoolActions(manager_) {}

    function expect(IPoolManager.ModifyLiquidityParams memory params) external {
        expectedModification = keccak256(abi.encode(params));
    }
}

contract HookPermissionsTest is Test {
    PoolManager manager;
    WarrantyHook hook;
    PositionOwnerHarness vault;
    PoolActions outsideLP;
    DemoToken token0;
    DemoToken token1;
    PoolKey key;

    function setUp() public {
        manager = new PoolManager(address(this));
        HookFactory factory = new HookFactory();
        hook = factory.create(manager, address(this), factory.mine(manager, address(this)));
        vault = new PositionOwnerHarness(manager);
        outsideLP = new PoolActions(manager);
        DemoToken a = new DemoToken("A", "A", 18);
        DemoToken b = new DemoToken("B", "B", 18);
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);
        key = PoolKey(Currency.wrap(address(token0)), Currency.wrap(address(token1)), 3000, 60, IHooks(address(hook)));
        token0.mint(address(this), 10 ether);
        token1.mint(address(this), 10 ether);
        token0.approve(address(vault), type(uint256).max);
        token1.approve(address(vault), type(uint256).max);
        token0.approve(address(outsideLP), type(uint256).max);
        token1.approve(address(outsideLP), type(uint256).max);
    }

    function testPoolBindingAndPublicLiquidity() public {
        _initialize();
        assertEq(uint160(address(hook)) & ((1 << 14) - 1), hook.FLAGS());
        assertEq(address(hook.manager()), address(manager));
        outsideLP.modify(key, _params(10 ether));
        BalanceDelta trade = outsideLP.swap(key, true, 0.01 ether, 0);
        assertGt(trade.amount1(), 0);
        BalanceDelta returned = outsideLP.modify(key, _params(-10 ether));
        assertGt(returned.amount0(), 0);
        assertGt(returned.amount1(), 0);
    }

    function testUnauthorizedBindingAndInitializationFail() public {
        vm.prank(address(11));
        vm.expectRevert(WarrantyHook.Unauthorized.selector);
        hook.bind(key, IWarrantedPositions(address(vault)));
        hook.bind(key, IWarrantedPositions(address(vault)));
        vm.prank(address(11));
        vm.expectRevert();
        manager.initialize(key, 1 << 96);
        manager.initialize(key, 1 << 96);
        vm.expectRevert(WarrantyHook.AlreadyBound.selector);
        hook.bind(key, IWarrantedPositions(address(vault)));
    }

    function testInvalidBindingAndWrongPoolFail() public {
        PoolKey memory wrong = key;
        wrong.hooks = IHooks(address(0));
        vm.expectRevert(WarrantyHook.InvalidBinding.selector);
        hook.bind(wrong, IWarrantedPositions(address(vault)));
        wrong = key;
        wrong.currency0 = Currency.wrap(address(0));
        vm.expectRevert(WarrantyHook.InvalidBinding.selector);
        hook.bind(wrong, IWarrantedPositions(address(vault)));
        vm.expectRevert(WarrantyHook.InvalidBinding.selector);
        hook.bind(key, IWarrantedPositions(address(11)));

        _initialize();
        wrong = key;
        wrong.fee = 500;
        vm.expectRevert();
        manager.initialize(wrong, 1 << 96);
    }

    function testDirectCallbackAndDonationsFail() public {
        _initialize();
        vm.expectRevert(WarrantyHook.Unauthorized.selector);
        hook.beforeAddLiquidity(address(vault), key, _params(1), "");
        vm.expectRevert(WarrantyHook.Unauthorized.selector);
        hook.beforeInitialize(address(this), key, 1 << 96);
        vm.expectRevert(WarrantyHook.Unauthorized.selector);
        hook.beforeRemoveLiquidity(address(vault), key, _params(-1), "");
        vm.expectRevert(WarrantyHook.Unauthorized.selector);
        hook.beforeDonate(address(this), key, 1, 1, "");
        outsideLP.modify(key, _params(10 ether));
        vm.expectRevert();
        outsideLP.donate(key);
    }

    function testVaultCanOnlyExecuteExactApprovedMutationIncludingFeePokes() public {
        _initialize();
        IPoolManager.ModifyLiquidityParams memory params = _params(10 ether);
        vm.expectRevert();
        vault.modify(key, params);

        vault.expect(params);
        vault.modify(key, params);
        params.liquidityDelta = 0;
        vm.expectRevert();
        vault.modify(key, params);

        params.liquidityDelta = -10 ether;
        vm.expectRevert();
        vault.modify(key, params);

        vault.expect(params);
        BalanceDelta closed = vault.modify(key, params);
        assertGt(closed.amount0(), 0);
    }

    function testConstructorRejectsWrongBits() public {
        address predicted = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        assertNotEq(uint160(predicted) & ((1 << 14) - 1), hook.FLAGS());
        vm.expectRevert(WarrantyHook.InvalidHookAddress.selector);
        new WarrantyHook(manager, address(this));
    }

    function _initialize() private {
        hook.bind(key, IWarrantedPositions(address(vault)));
        manager.initialize(key, 1 << 96);
    }

    function _params(int256 signedLiquidity) private pure returns (IPoolManager.ModifyLiquidityParams memory) {
        return IPoolManager.ModifyLiquidityParams(-600, 600, signedLiquidity, bytes32(uint256(1)));
    }
}
