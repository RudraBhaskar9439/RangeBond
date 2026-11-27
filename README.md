# RangeBond

**Run a bonded Uniswap v4 rebalance against the range it recommends replacing.**

RangeBond is a Unichain Sepolia project for UHI11’s **Active Management & Curation** theme, under **Performance & Strategy Hooks**. A treasury funds two matching concentrated-liquidity positions. A curator posts a bond and reranges one position. The original position stays live in the same pool as the benchmark. At settlement both positions are closed, marked at the same Uniswap v3 reference price, and compared. The curator earns a share of the improvement or pays a share of the shortfall from the bond.

[RangeBond website](https://rangebond.vercel.app/) · [Open the terminal](https://rangebond.vercel.app/?view=terminal) · [Product docs](https://rangebond.vercel.app/?view=docs) · [Architecture](docs/architecture.md) · [Uniswap integration](Uniswap.md) · [Verification](docs/verification.md) · [Uniswap feedback](feedback.md)

The site uses the public Unichain Sepolia testnet contracts. Use the local instructions below to run the frontend from this repository.

## Why benchmark a rebalance?

Trading fees are one component of an LP position’s result. RangeBond compares the two positions’ recovered tokens, accrued fees and unused inventory at one reference price. That distinction changes who gets paid.

| Unichain Sepolia outcome | Curated range | Original range | Payment |
| --- | ---: | ---: | --- |
| Both ranges trade, curator leads | 80,223.126323 | 80,158.436084 | 12.938047 to the curator |
| Curated range earns more fees and finishes behind | 78,307.608702 | 78,386.169345 | 15.712128 to the treasury |

Values are in demo USDC. In the second round the curator’s range earned **50.792391** in fees versus **33.220031** for the original range, yet finished **78.560643** behind on total marked value. [Curator-win settlement](https://sepolia.uniscan.xyz/tx/0x3a7472ab464768f9264a2c294f2de957cfcb6f3c906773d6a9298a4f9c7bb6ca) · [Treasury-win settlement](https://sepolia.uniscan.xyz/tx/0x3288b095f5c07bcba8616341cd891548079cbd01ccc5a8316e41397d11eac850)

## How a trial works

1. **Create.** The treasury names a separate curator. `TrialFactory` deploys a hook with the required callback flags, binds it to a new vault, and initializes the pool through the official v4 `PoolManager`.
2. **Fund.** The treasury deposits equal token budgets for the two positions plus a reserve. The curator deposits a matching USDC bond. The demo cap is 100 USDC each.
3. **Move.** The curator authorizes one range change. The app proposes a narrower demo range, and the contract accepts eligible range parameters. The vault removes and remints only the trial position in one v4 unlock. The benchmark stays at its original ticks.
4. **Settle.** From maturity until the deadline, anyone can close both positions and mark their inventories with the same v3 time-weighted price. The demo transfers 20% of the absolute difference, rounded down to the smallest USDC unit and capped at 100 USDC. Outperformance is paid from the treasury reserve. Underperformance is paid from the curator bond.
5. **Claim.** Each role withdraws its own credit. Either party can cancel before the move. If the settlement window expires, anyone can close the positions and release escrows without a performance payment.

## Reviewer guide

| Question | Where to verify |
| --- | --- |
| What does the hook enforce? | [WarrantyHook.sol](src/WarrantyHook.sol) and [HookPermissions.t.sol](test/HookPermissions.t.sol) |
| Why use v4 core rather than just store a before-and-after score? | [RoundVault.sol](src/RoundVault.sol) calls v4 for the actual positions and deltas. [Uniswap.md](Uniswap.md) maps each primitive to a call site. |
| Does the contract pay in both directions? | [SettlementMath.sol](src/SettlementMath.sol) and [EndToEnd.t.sol](test/EndToEnd.t.sol) |
| Where do the live numbers come from? | [Machine-readable testnet results](web/src/proof.json) and [transaction receipts](docs/verification.md#unichain-sepolia-receipts) |
| Does a connected wallet get a new vault? | [TrialFactory.sol](src/TrialFactory.sol), [factory test](test/TrialFactory.t.sol), and the [public creation transaction](https://sepolia.uniscan.xyz/tx/0xd47da64dfb8cf2b8eb39ef19df3dfe5d91d6c7ebc859268d0195142c05f9f21e) |
| How can I reproduce the checks? | [Commands and control matrix](docs/verification.md) and [GitHub Actions](https://github.com/RudraBhaskar9439/rangebond/actions/workflows/ci.yml) |

## Run it locally

Use Node.js 22.12+ and Foundry 1.7.1. For a fresh checkout, initialize the pinned dependencies and start the frontend.

```sh
git submodule update --init --recursive
npm ci
npm ci --prefix web
npm run --prefix web dev
```

From the homepage, **Launch terminal** opens the workspace. The results section links directly to both completed trial vaults and their public receipts. You can inspect both demos without a wallet. The terminal shows candles or a price line, swap volume, and a trade tape sourced from the vault pool's Uniswap v4 events. **Trial actions**, above the chart, shows the vault’s progress and keeps **Settle trial** visible with the next required step. Use **New trial** and a browser Ethereum wallet for write actions. The treasury and curator each need Unichain Sepolia ETH for gas. **Copy trial link** creates a URL that opens the shared vault directly in the terminal.

```sh
forge fmt --check
forge test -vv
forge coverage --exclude-tests --no-match-coverage '^script/' --report summary --report lcov > coverage.txt
python3 script/check-coverage.py coverage.txt
npm run --prefix web coverage
npm run --prefix web build
```

CI requires 100% measured line, statement, branch and function coverage for the five first-party Solidity files and all application JavaScript and JSX. Browser checks and on-chain receipts provide separate evidence for the interface and deployment.

## Release scope

This release uses freely mintable demo assets, one range change per trial, a 60-second trial and a 30-minute settlement window. The benchmark is an unchanged **live position in the same pool**, so both sleeves experience the market that the new liquidity distribution helps create. The comparison measures relative marked value at the closing transaction. A production release would require an independent audit, validation of the oracle market and settlement parameters, and analysis of liquidity and curator incentives with real assets.
