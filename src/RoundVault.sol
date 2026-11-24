// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {SafeTransferLib} from "solmate/src/utils/SafeTransferLib.sol";
import {WarrantyHook, IWarrantedPositions} from "./WarrantyHook.sol";
import {SettlementMath} from "./SettlementMath.sol";

interface IReferencePrice {
    function quote() external view returns (uint256 usdcPerWeth);
    function weth() external view returns (address);
    function usdc() external view returns (address);
}

/// @notice A single funded range decision against an unchanged, equally funded position.
contract RoundVault is IUnlockCallback, IWarrantedPositions {
    using SafeTransferLib for ERC20;
    using StateLibrary for IPoolManager;
    using TransientStateLibrary for IPoolManager;

    error Unauthorized();
    error InvalidTerms();
    error InvalidPhase();
    error AlreadyFunded();
    error InvalidBudget();
    error InvalidMove();
    error InsufficientInventory();
    error NoPendingOperation();
    error OutsideSettlementWindow();
    error InvalidQuote();
    error NoCredit();

    enum Phase {
        Configured,
        Ready,
        Live,
        Settled,
        Cancelled,
        Expired
    }
    enum Operation {
        None,
        Seed,
        Move,
        Close
    }

    struct Terms {
        int24 originalLower;
        int24 originalUpper;
        int24 lowerBound;
        int24 upperBound;
        uint128 seedLiquidity;
        uint128 minTrialLiquidity;
        uint128 cap;
        uint16 shareBps;
        uint32 duration;
        uint32 grace;
    }

    struct Position {
        int24 lower;
        int24 upper;
        uint128 liquidity;
        uint256 idle0;
        uint256 idle1;
    }

    struct Move {
        int24 lower;
        int24 upper;
        uint128 liquidity;
    }

    struct Comparison {
        uint256 price;
        uint256 trialValue;
        uint256 benchmarkValue;
        bool curatorEarns;
        uint256 payment;
    }

    bytes32 public constant BENCHMARK_SALT = keccak256("warranty benchmark");
    bytes32 public constant TRIAL_SALT = keccak256("warranty trial");
    uint128 private constant MAX_LIQUIDITY = uint128(type(int128).max);

    IPoolManager public immutable manager;
    PoolId public immutable poolId;
    ERC20 public immutable token0;
    ERC20 public immutable token1;
    ERC20 public immutable settlementToken;
    bool public immutable wethIs0;
    address public immutable treasury;
    address public immutable curator;
    IReferencePrice public immutable referencePrice;

    PoolKey public poolKey;
    Terms public terms;
    Position public benchmark;
    Position public trial;

    Phase public phase;
    bool public treasuryFunded;
    bool public bondFunded;
    uint256 public maturity;
    uint256 public settlementDeadline;
    bytes32 public override expectedModification;
    Operation private operation;
    Comparison public comparison;
    uint256 public treasuryCredit0;
    uint256 public treasuryCredit1;
    uint256 public curatorCredit;

    event TreasuryFunded(uint128 currency0PerPosition, uint128 currency1PerPosition, uint128 rewardReserve);
    event BondFunded(uint128 bond);
    event RoundReady();
    event TrialMoved(int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 maturity, uint256 deadline);
    event PositionFees(bytes32 indexed salt, int128 amount0, int128 amount1);
    event Settlement(uint256 quote, uint256 trialValue, uint256 benchmarkValue, address indexed payee, uint256 payment);
    event RoundClosed(Phase indexed outcome, uint256 treasuryAmount0, uint256 treasuryAmount1, uint256 curatorUsdc);
    event Claimed(address indexed payee, uint256 amount0, uint256 amount1, uint256 curatorUsdc);

    constructor(
        IPoolManager manager_,
        PoolKey memory key_,
        address treasury_,
        address curator_,
        IReferencePrice referencePrice_,
        Terms memory terms_
    ) {
        if (treasury_ == address(0) || curator_ == address(0) || treasury_ == curator_) {
            revert InvalidTerms();
        }
        if (address(WarrantyHook(address(key_.hooks)).manager()) != address(manager_)) revert InvalidTerms();
        address weth = referencePrice_.weth();
        address usdc = referencePrice_.usdc();
        address asset0 = Currency.unwrap(key_.currency0);
        address asset1 = Currency.unwrap(key_.currency1);
        bool isWeth0 = asset0 == weth;
        if (isWeth0 ? asset1 != usdc : asset0 != usdc || asset1 != weth) revert InvalidTerms();
        if (ERC20(weth).decimals() != 18 || ERC20(usdc).decimals() != 6) revert InvalidTerms();
        _validateTerms(key_.tickSpacing, terms_);

        manager = manager_;
        poolKey = key_;
        poolId = key_.toId();
        treasury = treasury_;
        curator = curator_;
        token0 = ERC20(asset0);
        token1 = ERC20(asset1);
        settlementToken = ERC20(usdc);
        wethIs0 = isWeth0;
        referencePrice = referencePrice_;
        terms = terms_;
    }

    function _validateTerms(int24 tickSpacing, Terms memory t) private pure {
        if (
            tickSpacing <= 0 || t.lowerBound < TickMath.MIN_TICK || t.upperBound > TickMath.MAX_TICK
                || t.originalLower < t.lowerBound || t.originalUpper > t.upperBound
                || !_validTicks(t.originalLower, t.originalUpper, tickSpacing) || t.seedLiquidity == 0
                || t.seedLiquidity > MAX_LIQUIDITY || t.minTrialLiquidity == 0 || t.minTrialLiquidity > MAX_LIQUIDITY
                || t.cap == 0 || t.shareBps == 0 || t.shareBps > 10_000 || t.duration == 0 || t.grace == 0
        ) revert InvalidTerms();
    }

    function fundTreasury(uint128 per0, uint128 per1) external {
        if (msg.sender != treasury) revert Unauthorized();
        if (treasuryFunded) revert AlreadyFunded();
        if (phase != Phase.Configured) revert InvalidPhase();
        if (per0 == 0 || per1 == 0) revert InvalidBudget();
        (uint160 price,,,) = manager.getSlot0(poolId);
        if (!_inRange(price, terms.originalLower, terms.originalUpper)) revert InvalidBudget();

        treasuryFunded = true;
        token0.safeTransferFrom(treasury, address(this), uint256(per0) * 2);
        token1.safeTransferFrom(treasury, address(this), uint256(per1) * 2);
        settlementToken.safeTransferFrom(treasury, address(this), terms.cap);
        benchmark = Position(terms.originalLower, terms.originalUpper, terms.seedLiquidity, per0, per1);
        trial = benchmark;
        _unlock(Operation.Seed, "");
        emit TreasuryFunded(per0, per1, terms.cap);
        _updateReady();
    }

    function fundBond() external {
        if (msg.sender != curator) revert Unauthorized();
        if (bondFunded) revert AlreadyFunded();
        if (phase != Phase.Configured) revert InvalidPhase();
        bondFunded = true;
        settlementToken.safeTransferFrom(curator, address(this), terms.cap);
        emit BondFunded(terms.cap);
        _updateReady();
    }

    function start(int24 lower, int24 upper, uint128 liquidity) external {
        if (msg.sender != curator) revert Unauthorized();
        if (phase != Phase.Ready) revert InvalidPhase();
        if (
            lower < terms.lowerBound || upper > terms.upperBound || !_validTicks(lower, upper, poolKey.tickSpacing)
                || (lower == trial.lower && upper == trial.upper) || liquidity < terms.minTrialLiquidity
                || liquidity > MAX_LIQUIDITY
        ) revert InvalidMove();

        (uint160 price,,,) = manager.getSlot0(poolId);
        if (!_inRange(price, trial.lower, trial.upper) || !_inRange(price, lower, upper)) revert InvalidMove();

        _unlock(Operation.Move, abi.encode(Move(lower, upper, liquidity)));
        maturity = block.timestamp + terms.duration;
        settlementDeadline = maturity + terms.grace;
        phase = Phase.Live;
        emit TrialMoved(lower, upper, liquidity, maturity, settlementDeadline);
    }

    function settle() external {
        if (phase != Phase.Live) revert InvalidPhase();
        if (block.timestamp < maturity || block.timestamp >= settlementDeadline) revert OutsideSettlementWindow();
        uint256 price = referencePrice.quote();
        if (price == 0) revert InvalidQuote();

        _unlock(Operation.Close, "");
        uint256 trialValue = _value(trial, price);
        uint256 benchmarkValue = _value(benchmark, price);
        (bool curatorEarns, uint256 payment) =
            SettlementMath.split(trialValue, benchmarkValue, terms.shareBps, terms.cap);
        comparison = Comparison(price, trialValue, benchmarkValue, curatorEarns, payment);

        _close(Phase.Settled, curatorEarns, payment);
        address payee;
        if (payment != 0) payee = curatorEarns ? curator : treasury;
        emit Settlement(price, trialValue, benchmarkValue, payee, payment);
    }

    function cancel() external {
        if (msg.sender != treasury && msg.sender != curator) revert Unauthorized();
        if (phase != Phase.Configured && phase != Phase.Ready) revert InvalidPhase();
        if (treasuryFunded) _unlock(Operation.Close, "");
        _close(Phase.Cancelled, false, 0);
    }

    function expire() external {
        if (phase != Phase.Live) revert InvalidPhase();
        if (block.timestamp < settlementDeadline) revert OutsideSettlementWindow();
        _unlock(Operation.Close, "");
        _close(Phase.Expired, false, 0);
    }

    function claim() external {
        if (msg.sender == curator) {
            uint256 amount = curatorCredit;
            if (amount == 0) revert NoCredit();
            curatorCredit = 0;
            settlementToken.safeTransfer(curator, amount);
            emit Claimed(curator, 0, 0, amount);
        } else {
            if (msg.sender != treasury) revert Unauthorized();
            uint256 first = treasuryCredit0;
            uint256 second = treasuryCredit1;
            if (first == 0 && second == 0) revert NoCredit();
            treasuryCredit0 = 0;
            treasuryCredit1 = 0;
            if (first != 0) token0.safeTransfer(treasury, first);
            if (second != 0) token1.safeTransfer(treasury, second);
            emit Claimed(treasury, first, second, 0);
        }
    }

    function _value(Position storage position, uint256 price) private view returns (uint256) {
        (uint256 weth, uint256 usdc) = wethIs0 ? (position.idle0, position.idle1) : (position.idle1, position.idle0);
        return SettlementMath.value(weth, usdc, price);
    }

    function _close(Phase outcome, bool curatorEarns, uint256 payment) private {
        uint256 treasuryReserve = treasuryFunded ? terms.cap : 0;
        uint256 bond = bondFunded ? terms.cap : 0;
        if (curatorEarns) {
            treasuryReserve -= payment;
            bond += payment;
        } else {
            treasuryReserve += payment;
            bond -= payment;
        }

        treasuryCredit0 = benchmark.idle0 + trial.idle0 + (wethIs0 ? 0 : treasuryReserve);
        treasuryCredit1 = benchmark.idle1 + trial.idle1 + (wethIs0 ? treasuryReserve : 0);
        curatorCredit = bond;
        phase = outcome;
        emit RoundClosed(outcome, treasuryCredit0, treasuryCredit1, curatorCredit);
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(manager)) revert Unauthorized();
        Operation requested = operation;
        if (requested == Operation.None) revert NoPendingOperation();
        operation = Operation.None;

        if (requested == Operation.Seed) {
            _modify(benchmark, BENCHMARK_SALT, int256(uint256(benchmark.liquidity)));
            _modify(trial, TRIAL_SALT, int256(uint256(trial.liquidity)));
        } else if (requested == Operation.Move) {
            Move memory move = abi.decode(data, (Move));
            _burn(trial, TRIAL_SALT);
            trial.lower = move.lower;
            trial.upper = move.upper;
            trial.liquidity = move.liquidity;
            _modify(trial, TRIAL_SALT, int256(uint256(move.liquidity)));
        } else {
            _burn(benchmark, BENCHMARK_SALT);
            _burn(trial, TRIAL_SALT);
        }

        _settleCurrency(poolKey.currency0, token0);
        _settleCurrency(poolKey.currency1, token1);
        return "";
    }

    function _updateReady() private {
        if (treasuryFunded && bondFunded) {
            phase = Phase.Ready;
            emit RoundReady();
        }
    }

    function _unlock(Operation op, bytes memory data) private {
        operation = op;
        manager.unlock(data);
    }

    function _burn(Position storage position, bytes32 salt) private {
        _modify(position, salt, -int256(uint256(position.liquidity)));
        position.liquidity = 0;
    }

    function _modify(Position storage position, bytes32 salt, int256 liquidityDelta) private {
        IPoolManager.ModifyLiquidityParams memory params =
            IPoolManager.ModifyLiquidityParams(position.lower, position.upper, liquidityDelta, salt);
        expectedModification = keccak256(abi.encode(params));
        (BalanceDelta delta, BalanceDelta fees) = manager.modifyLiquidity(poolKey, params, "");
        expectedModification = bytes32(0);
        position.idle0 = _applyDelta(position.idle0, delta.amount0());
        position.idle1 = _applyDelta(position.idle1, delta.amount1());
        emit PositionFees(salt, fees.amount0(), fees.amount1());
    }

    function _applyDelta(uint256 balance, int128 delta) private pure returns (uint256) {
        if (delta >= 0) return balance + uint128(delta);
        uint256 debit = uint256(-int256(delta));
        if (debit > balance) revert InsufficientInventory();
        return balance - debit;
    }

    function _settleCurrency(Currency currency, ERC20 token) private {
        int256 delta = manager.currencyDelta(address(this), currency);
        if (delta > 0) {
            manager.take(currency, address(this), uint256(delta));
        } else if (delta < 0) {
            manager.sync(currency);
            token.safeTransfer(address(manager), uint256(-delta));
            manager.settle();
        }
    }

    function _validTicks(int24 lower, int24 upper, int24 spacing) private pure returns (bool) {
        return lower < upper && lower % spacing == 0 && upper % spacing == 0;
    }

    function _inRange(uint160 price, int24 lower, int24 upper) private pure returns (bool) {
        return price > TickMath.getSqrtPriceAtTick(lower) && price < TickMath.getSqrtPriceAtTick(upper);
    }
}
