<p align="center"><img src="web/public/rangebond.png" width="64" alt="RangeBond logo"></p>

<h1 align="center">RangeBond</h1>

<p align="center"><strong>Benchmark a Uniswap v4 range move with real liquidity and a curator bond.</strong></p>

<p align="center">
  <a href="https://rangebond.vercel.app/">Live demo</a> ·
  <a href="https://rangebond.vercel.app/?view=terminal">Terminal</a> ·
  <a href="https://rangebond.vercel.app/?view=docs">Product docs</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="#deployment-addresses">Contracts</a> ·
  <a href="#test-evidence">Test evidence</a>
</p>

**UHI11 Hookathon · Active Management & Curation · Performance & Strategy Hooks**

RangeBond gives a treasury an on-chain way to evaluate a curator’s proposed liquidity range. The treasury funds two matching positions in one Uniswap v4 pool. The curator posts a bond and moves one position. The original range stays live as the benchmark. At settlement, the vault closes both positions, values them at the same Uniswap v3 time-weighted price, and allocates a capped payment from the treasury reserve or curator bond.

[![RangeBond terminal on Unichain Sepolia showing WETH/USDC candles, six recorded swaps and the 15.71 demo USDC treasury settlement](docs/images/terminal.png)](https://rangebond.vercel.app/?round=0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE)

## Try it

The two recorded examples open without a wallet. The chart shows pool swaps and links to their Uniscan transactions. **Positions** shows the final value and collected fees, and **On-chain history** links to the range move, settlement, and claim.

| Trial on Unichain Sepolia | Trial value | Original value | Performance payment | Verify |
| --- | ---: | ---: | --- | --- |
| [Treasury claims](https://rangebond.vercel.app/?round=0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE) | 78,307.608702 | 78,386.169345 | **15.712128 to the treasury** | [Settlement](https://sepolia.uniscan.xyz/tx/0x3288b095f5c07bcba8616341cd891548079cbd01ccc5a8316e41397d11eac850) · [Claim](https://sepolia.uniscan.xyz/tx/0x500dd8583f5dde81cabcdce5a52fd783b2c50f84577b826469d76d163a3a4c59) |
| [Curator earns](https://rangebond.vercel.app/?round=0xc546C8FE20A3b9A8D1C9E8946513EfEC3d2Fd3dD) | 80,223.126323 | 80,158.436084 | **12.938047 to the curator** | [Settlement](https://sepolia.uniscan.xyz/tx/0x3a7472ab464768f9264a2c294f2de957cfcb6f3c906773d6a9298a4f9c7bb6ca) · [Claim](https://sepolia.uniscan.xyz/tx/0x2f19bb9854ce93f725361067db754b1381e4623d565b3410cbfe983eeaab3f4e) |
| [Submission walkthrough](https://rangebond.vercel.app/?round=0xA5a1212279D555A9aFB5618Ef878D69b7C908Dc5) | 78,897.025081 | 78,893.857728 | **0.633470 to the curator** | [Create](https://sepolia.uniscan.xyz/tx/0x192c66df0969802d6b48f8ac0cf02d3a4a78315af70387715d6bab097e5cc585) · [Claim](https://sepolia.uniscan.xyz/tx/0x298c1d1b59f5344ea1c3585b1de28d5651db3ab9ba9bf4020735fbdd2e2fbc1b) |

All amounts are in **demo USDC**. In **Treasury claims**, the moved range earned **50.792391** in fees versus **33.220031** for the original range, yet finished **78.560643** behind on total marked value. In the submission walkthrough the curator’s **100.633470** claim includes the returned **100** bond and the **0.633470** performance payment. The [receipt and verification guide](docs/verification.md) shows how to check the on-chain numbers.

## How it works

1. **Create.** The treasury names a separate curator. [TrialFactory](src/TrialFactory.sol) deploys and binds the hook and vault, then initializes the v4 pool.
2. **Fund.** The treasury supplies equal token budgets for both positions and a reward reserve. The curator supplies the bond. [RoundVault](src/RoundVault.sol) accounts for each position and escrow.
3. **Move.** The curator authorizes the vault to remove and remint the trial position in one v4 unlock. Distinct salts keep the benchmark and trial positions separate. [WarrantyHook](src/WarrantyHook.sol) checks the authorized vault changes at the callback boundary. Public swaps and third-party liquidity stay available.
4. **Settle.** The demo matures after 60 seconds and gives any wallet 30 minutes to settle. The vault values the closed positions and unused inventory using one 60-second TWAP from a separate [Uniswap v3 price adapter](src/UniswapReferencePrice.sol). [SettlementMath](src/SettlementMath.sol) applies `min(floor(abs(trial − benchmark) × 20%), cap)` in six-decimal base units. The cap is **100 demo USDC**.
5. **Claim.** Each role withdraws its resulting credit. The reserve pays the curator on outperformance. The bond pays the treasury on underperformance. Cancellation before the move and expiry after the settlement window release available balances with a zero performance payment.

To run your own trial, use **New trial** in the terminal. The treasury and curator use separate wallet accounts, each with **Unichain Sepolia ETH** for gas. The terminal guides the roles through funding, moving, settling, and claiming. **Copy trial link** opens the same vault on another device. [Architecture diagram](docs/architecture.md) · [Uniswap primitives and call sites](Uniswap.md)

## Deployment addresses

**Unichain Sepolia** · Chain ID **1301** · [RPC endpoint](https://sepolia.unichain.org) · [Uniscan explorer](https://sepolia.uniscan.xyz)

### Shared contracts

| Contract | Address | Use |
| --- | --- | --- |
| Uniswap v4 PoolManager | [`0x00B036B58a818B1BC34d502D3fE730Db729e62AC`](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) | Official v4 pool initialization, liquidity and swaps |
| Uniswap v4 StateView | [`0xc199F1072a74D4e905ABa1A84d9a45E2546B6222`](https://sepolia.uniscan.xyz/address/0xc199F1072a74D4e905ABa1A84d9a45E2546B6222) | Official v4 pool-state reads |
| Uniswap v3 Factory | [`0x1F98431c8aD98523631AE4a59f267346ea31F984`](https://sepolia.uniscan.xyz/address/0x1F98431c8aD98523631AE4a59f267346ea31F984) | Official factory that identifies the reference pool |
| TrialFactory | [`0x0FBC8ac333a3B128335a43dE33942A4D6EdC1d8F`](https://sepolia.uniscan.xyz/address/0x0FBC8ac333a3B128335a43dE33942A4D6EdC1d8F) | Creates and registers new trials |
| UniswapReferencePrice | [`0x7417240495A6F8176e861dD22390E8597BB64851`](https://sepolia.uniscan.xyz/address/0x7417240495A6F8176e861dD22390E8597BB64851) | Reads and validates the common v3 settlement quote |
| v3 reference pool | [`0xD0d21C8372B4E1EC956F4dBE635C02996977DFd8`](https://sepolia.uniscan.xyz/address/0xD0d21C8372B4E1EC956F4dBE635C02996977DFd8) | Demo WETH/USDC observation market |
| ReferenceMarket | [`0xFb46399B84B3BDA06e7586c9f6e0f57EeC4e8980`](https://sepolia.uniscan.xyz/address/0xFb46399B84B3BDA06e7586c9f6e0f57EeC4e8980) | Demo v3 mint and swap helper |
| PoolActions | [`0xC6F0643B293E0cf0D2465790b180b82a4392F354`](https://sepolia.uniscan.xyz/address/0xC6F0643B293E0cf0D2465790b180b82a4392F354) | Demo v4 swap helper |
| Demo WETH | [`0x994b571875071eC6B4708a75ed1F9C941c3fB02E`](https://sepolia.uniscan.xyz/address/0x994b571875071eC6B4708a75ed1F9C941c3fB02E) | Mintable 18-decimal test asset |
| Demo USDC | [`0x175aA3F142Ff40cDDECCFb8218dEb353A6047FF1`](https://sepolia.uniscan.xyz/address/0x175aA3F142Ff40cDDECCFb8218dEb353A6047FF1) | Mintable six-decimal test asset and settlement token |
| DemoCurator | [`0xe7194f090693b375fb1f394194Aa60a77315A5f1`](https://sepolia.uniscan.xyz/address/0xe7194f090693b375fb1f394194Aa60a77315A5f1) | On-chain actor used to stage recorded trials |

[Official v4 deployments](https://developers.uniswap.org/docs/protocols/v4/deployments) · [Official v3 Unichain deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-unichain-deployments) · [Frontend network configuration](web/src/network.js)

### Recorded and walkthrough trials

Each trial has its own `RoundVault` and `WarrantyHook`. Use the vault’s `poolId()` and `poolKey()` getters to identify its pool in `PoolManager`.

| Trial | RoundVault | WarrantyHook |
| --- | --- | --- |
| Curator earns | [`0xc546C8FE20A3b9A8D1C9E8946513EfEC3d2Fd3dD`](https://sepolia.uniscan.xyz/address/0xc546C8FE20A3b9A8D1C9E8946513EfEC3d2Fd3dD) | [`0xbDB7223AEa9a47dD781e694d29fbFC0B3Cc1EA20`](https://sepolia.uniscan.xyz/address/0xbDB7223AEa9a47dD781e694d29fbFC0B3Cc1EA20) |
| Treasury claims | [`0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE`](https://sepolia.uniscan.xyz/address/0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE) | [`0xE37309c92A8B9EDA0D523CBAda0D9f5F12252a20`](https://sepolia.uniscan.xyz/address/0xE37309c92A8B9EDA0D523CBAda0D9f5F12252a20) |
| First factory-created trial | [`0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8`](https://sepolia.uniscan.xyz/address/0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8) | [`0x256E2e9593BfEAD9c735B9277Cb984eEEe0Dea20`](https://sepolia.uniscan.xyz/address/0x256E2e9593BfEAD9c735B9277Cb984eEEe0Dea20) |
| Earlier zero-payment walkthrough | [`0x851B83B720FFf20A31d395e0ad21d05D5B279935`](https://sepolia.uniscan.xyz/address/0x851B83B720FFf20A31d395e0ad21d05D5B279935) | [`0x57EF432002A7b1bAdCb0806463769F76F0F42A20`](https://sepolia.uniscan.xyz/address/0x57EF432002A7b1bAdCb0806463769F76F0F42A20) |
| Submission walkthrough | [`0xA5a1212279D555A9aFB5618Ef878D69b7C908Dc5`](https://sepolia.uniscan.xyz/address/0xA5a1212279D555A9aFB5618Ef878D69b7C908Dc5) | [`0xb246D05F0DCFfa71e7669f3c6ee6622A01b92a20`](https://sepolia.uniscan.xyz/address/0xb246D05F0DCFfa71e7669f3c6ee6622A01b92a20) |

Shared contract bytecode and trial getters were checked against the public RPC. The [verification guide](docs/verification.md#unichain-sepolia-receipts) links the corresponding receipts. The terminal’s [proof JSON](web/src/proof.json) contains settlement values and receipts for its recorded examples.

## Test evidence

**80 tests passed.** The figures below cover the five first-party Solidity files and ten application JS/JSX modules in the CI coverage scope. [Passing CI run for source revision `eb3778c`](https://github.com/RudraBhaskar9439/rangebond/actions/runs/46017639017) · [CI workflow](.github/workflows/ci.yml)

| Suite | Tests passed | Measured lines | Statements | Branches | Functions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Foundry | 36 / 36 | **302 / 302** | 447 / 447 | 71 / 71 | 41 / 41 |
| Vitest with V8 | 44 / 44 | **488 / 488** | 576 / 576 | 401 / 401 | 153 / 153 |

**Solidity · Foundry coverage**

[![Foundry terminal screenshot showing 36 tests passed and 100% coverage across all five production Solidity files](docs/images/foundry-coverage.png)](docs/images/foundry-coverage.png)

**Frontend · Vitest coverage**

[![Vitest terminal screenshot showing 44 tests passed and 100% coverage across ten application modules](docs/images/vitest-coverage.png)](docs/images/vitest-coverage.png)

The screenshots are from the Kiro terminal recording. The counts were reproduced with the commands below. See the [test and control matrix](docs/verification.md#verify-locally) for the hook permissions, lifecycle, oracle, payout, and UI cases.

## Run locally

Use Foundry **1.7.1** and Node.js **22.12+**. From the repository root, install the pinned dependencies and start the frontend.

```sh
git submodule update --init --recursive
npm ci
npm ci --prefix web
npm run --prefix web dev
```

Run the same formatting, test, coverage, and build checks used by CI.

```sh
forge fmt --check
forge build
forge test -vv
forge coverage --exclude-tests --no-match-coverage '^script/' --report summary --report lcov > coverage.txt
python3 script/check-coverage.py coverage.txt
npm run --prefix web coverage
npm run --prefix web build
```

The [verification guide](docs/verification.md#replay-the-wallet-operations-on-a-fork) also shows how to replay wallet operations against forked Unichain state.

## Repository guide

| Start here | What it covers |
| --- | --- |
| [Architecture](docs/architecture.md) | Contract topology, trial lifecycle and settlement |
| [Uniswap integration](Uniswap.md) | v4 callback flags, salted positions, flash accounting and the v3 oracle |
| [Verification](docs/verification.md) | Receipts, runtime checks, test cases and reproducible commands |
| [Uniswap feedback](feedback.md) | Builder experience and concrete improvements to the existing guides |
| [Agent and contributor guide](AGENTS.md) | Source entry points, protocol invariants and checks by area |

### Release scope

RangeBond is a hackathon prototype deployed to **Unichain Sepolia** with mintable test assets and one range move per trial. Its benchmark is a live position in the same v4 pool, so both sleeves experience the liquidity distribution created by the move. The result measures relative marked value at settlement. Real-asset deployment would require an independent audit and validation of the oracle market, settlement parameters, and economic incentives.
