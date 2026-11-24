# Rebalance Warranty

Rebalance Warranty is a Uniswap v4 hook for UHI11’s Performance & Strategy Hooks theme. A treasury funds two equal LP positions. A curator posts a USDC bond and reranges one position. The other stays at the original ticks as a live benchmark. When the round closes, the curator earns an agreed share of any improvement or pays that share of any shortfall. Both directions share a cap.

The demo uses 20% and a cap of 100 demo USDC. The treasury reserves the maximum performance fee upfront. The curator escrows the same amount. Only the net difference settles between them.

## Use the app

[Open Rebalance Warranty](https://rebalance-warranty.quiet-buddy-9104.chatgpt.site) to compare the two completed demos and inspect the on-chain receipts. The hosted app is private to the site owner.

Choose **New trial**, connect an Ethereum wallet on Unichain Sepolia, and enter a separate curator address. Share the resulting vault link with the curator. The treasury funds the two positions and reserve with demo tokens. The curator posts the bond and moves the trial position. After 60 seconds, anyone can settle using the independent Uniswap v3 price. The treasury and curator each claim their balances from the vault. Both wallets need Unichain Sepolia ETH for gas.

Use the vault URL to reopen a trial from another browser or wallet.

## Run it locally

Use Node.js 22.12 or later and Foundry 1.7.1.

```sh
git submodule update --init lib/v4-core lib/forge-std
git -C lib/v4-core submodule update --init lib/solmate
npm ci
forge fmt --check
forge build
forge test -vv
forge coverage --exclude-tests --no-match-coverage '^script/' --report summary --report lcov > coverage.txt
python3 script/check-coverage.py coverage.txt
npm ci --prefix web
npm run --prefix web coverage
npm run --prefix web build
npm run --prefix web dev
```

Versions used for verification are Foundry 1.7.1, Solidity 0.8.26, Uniswap v4-core v4.0.0, and the Uniswap v3-core 1.0.1 factory artifact. Git pins the Solidity dependencies and the npm lockfile pins the v3 artifact.

## Contract flow

| Contract | Responsibility |
| --- | --- |
| `WarrantyHook` | Binds one v4 pool and one vault. Guards vault-owned liquidity changes at the pool boundary and rejects pool donations. Other LPs can enter or exit and everyone can swap. |
| `RoundVault` | Owns two salted v4 positions, holds both escrows, and separates each sleeve’s token inventory. Uses one unlock to burn and remint the trial, then one unlock to close both positions. |
| `UniswapReferencePrice` | Reads observations from a separate factory-verified v3 market. Checks freshness, observation window, and harmonic liquidity before quoting USDC per WETH. |
| `SettlementMath` | Marks each sleeve’s actual position proceeds and idle balances. Applies the agreed basis-point share and cap. |
| `TrialFactory` | Creates a separate hook, vault, and v4 pool for each new trial. Registers the vault for discovery in the app. |

The curator can make one change while both positions’ relevant ranges contain the current price. The successor uses withdrawn inventory rather than an inventory swap. The benchmark stays funded in its original range. After maturity, any caller can settle within the grace window. If the window ends first, anyone can close the positions and refund the two escrows without a performance transfer. The assets and fees are marked at the actual closing transaction using the same reference quote. Each participant claims only their own credited balance.

## Verification gates

| Gate | Command or evidence |
| --- | --- |
| Real v4 mint, swap and close | `forge test --match-contract '^CoreFixtureTest$' -vv` |
| Hook binding, mutation guards and public swaps | `forge test --match-contract '^HookPermissionsTest$' -vv` |
| Funding, two matched positions and atomic move | `forge test --match-contract '^FundingAndMoveTest$' -vv` |
| Real v3 observations, unit math and signed payouts | `forge test --match-contract '^ReferenceAndMathTest$' -vv` |
| Settlement, cancellation, expiry and claims | `forge test --match-contract '^SettlementTest$' -vv` |
| Escrow solvency and transition invariants | `forge test --match-contract '^RoundInvariantTest$' -vv` |
| Actual v3 and v4 trading scenarios | `forge test --match-contract '^EndToEndTest$' -vv` |
| Trial creation and core pool registration | `forge test --match-contract '^TrialFactoryTest$' -vv` |
| React screens, wallet operations and UI state | `npm run --prefix web coverage` |

The test suite includes independent payout fixtures for an 80 USDC gain or shortfall, an exact tie, and both payout caps. The local end-to-end run using real v3 observations and v4 swaps produced a **12.938047 demo USDC** fee for the winning curator and a **16.583865 demo USDC** payment to the treasury when the active sleeve earned more swap fees but finished behind.

The CI gates require 100% measured line, statement, branch and function coverage for every first-party Solidity file under `src/` and all frontend JavaScript and JSX under `web/src/`. The Solidity stateful invariant handler exercises 128 sequences with depth 30. The deployment and test fixtures are verified through their own runs.

## Live Unichain Sepolia demo

Both trial rounds completed on public Unichain Sepolia (chain 1301) using freely mintable demo assets. The setup used 33 successful transactions. The live runtimes of both hooks, both vaults and the reference adapter match the local build. The pool and role bindings were verified from on-chain getters.

| Outcome | Hook | Vault | Payment in demo USDC | Range change | Settlement | Payment claimant |
| --- | --- | --- | ---: | --- | --- | --- |
| Curator earned | [v4 hook](https://sepolia.uniscan.xyz/address/0xbDB7223AEa9a47dD781e694d29fbFC0B3Cc1EA20) | [vault](https://sepolia.uniscan.xyz/address/0xc546C8FE20A3b9A8D1C9E8946513EfEC3d2Fd3dD) | 12.938047 | [Rebalance](https://sepolia.uniscan.xyz/tx/0x8088c075d5346bf4d84ffc1194a9baedf012b96189e5bd6bdc39daa2a9e1ec46) | [Settlement](https://sepolia.uniscan.xyz/tx/0x3a7472ab464768f9264a2c294f2de957cfcb6f3c906773d6a9298a4f9c7bb6ca) | [Claim](https://sepolia.uniscan.xyz/tx/0x2f19bb9854ce93f725361067db754b1381e4623d565b3410cbfe983eeaab3f4e) |
| Treasury received bond payout | [v4 hook](https://sepolia.uniscan.xyz/address/0xE37309c92A8B9EDA0D523CBAda0D9f5F12252a20) | [vault](https://sepolia.uniscan.xyz/address/0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE) | 15.712128 | [Rebalance](https://sepolia.uniscan.xyz/tx/0xe7962453ff20e22d4906c10aafae58383e8094c228329799421480a9d6fa47a8) | [Settlement](https://sepolia.uniscan.xyz/tx/0x3288b095f5c07bcba8616341cd891548079cbd01ccc5a8316e41397d11eac850) | [Claim](https://sepolia.uniscan.xyz/tx/0x500dd8583f5dde81cabcdce5a52fd783b2c50f84577b826469d76d163a3a4c59) |

In the losing round, the trial earned **50.792391 demo USDC** of trading fees at the settlement mark. The old range earned **33.220031**. After marking both inventories and accrued fees, the trial was worth **78307.608702** and the old range was worth **78386.169345**. The contract charged the curator **15.712128 demo USDC** from its bond.

The [reference-price adapter](https://sepolia.uniscan.xyz/address/0x7417240495A6F8176e861dD22390E8597BB64851) uses a separate [Uniswap v3 reference pool](https://sepolia.uniscan.xyz/address/0xd0d21c8372b4e1ec956f4dbe635c02996977dfd8). Contract verification here means locally matching deployed runtime and checking configured values.

### First factory-created trial

The deployed [TrialFactory](https://sepolia.uniscan.xyz/address/0x0FBC8ac333a3B128335a43dE33942A4D6EdC1d8F) created [this vault](https://sepolia.uniscan.xyz/address/0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8) and its own [v4 hook](https://sepolia.uniscan.xyz/address/0x256E2e9593BfEAD9c735B9277Cb984eEEe0Dea20). The same wallet code used by the app created and funded the trial, refreshed the reference, traded through v4, settled, and withdrew treasury funds. A separate on-chain demo actor posted the bond, moved the range, and withdrew the curator’s balance. The curator earned **1.577076 demo USDC**, and both claim balances are zero. [Open this round in the app](https://rebalance-warranty.quiet-buddy-9104.chatgpt.site/?round=0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8).

| Stage | On-chain proof |
| --- | --- |
| Create | [Factory transaction](https://sepolia.uniscan.xyz/tx/0xd47da64dfb8cf2b8eb39ef19df3dfe5d91d6c7ebc859268d0195142c05f9f21e) |
| Move | [Curator transaction](https://sepolia.uniscan.xyz/tx/0x8e6d398dc65e21418875719d61d12f2a6cfd42f0929d960d1bc943ce842b61fb) |
| Settle | [Comparison and payout](https://sepolia.uniscan.xyz/tx/0x9a9cbb449e0d99adcf350e9ce29c3a8ea8357315794b276d55f6c87ee6c217ac) |
| Claim | [Treasury](https://sepolia.uniscan.xyz/tx/0x4bfe0202d142bf5658df99fa635ff0293c4439d49843bd8582bee0bb6b9b7c84) · [Curator](https://sepolia.uniscan.xyz/tx/0x68c13e2b37c72c1ab908e57fcf09a03cb16acd23c30dcf63af3c2718f57f795f) |

## Unichain Sepolia rehearsal

The official deployments used are v4 PoolManager `0x00B036B58a818B1BC34d502D3fE730Db729e62aC` and v3 Factory `0x1F98431c8aD98523631AE4a59f267346ea31F984`. The fork reference block is **68639046**. In a separate terminal, start a local fork.

```sh
anvil --fork-url https://sepolia.unichain.org --fork-block-number 68639046 --port 18545
```

Then run the same end-to-end suite against the deployed core contracts.

```sh
forge test --offline --disable-labels --fork-url http://127.0.0.1:18545 \
  --match-contract '^EndToEndTest$' -vv
```

The deployment, trading, and settlement scripts also ran end to end on this fork. The winning round credited **12.938047 demo USDC** to the curator. The losing round credited **15.712128 demo USDC** from the bond to the treasury. Runtime comparison matched the deployed hook, vault, and reference adapter to the local build. The fork used a default Anvil account and simulated test assets.

## Public demo flow

The following workflow uses testnet assets and two separate rounds. `DeployDemo` seeds a v3 reference market, deploys two v4 hooks and vaults, funds both escrows, and prints the generated addresses. The authorized testnet signer acts as treasury and controls a separate testnet curator actor.

1. Set `RPC_URL=https://sepolia.unichain.org` and `DEMO_SENDER` to your signing wallet’s public address.
2. Preflight and check the gas estimate.

   ```sh
   forge script script/DeployDemo.s.sol:DeployDemo --offline --disable-labels \
     --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" -vv
   ```

3. Use the same command with `--broadcast --browser --slow` for browser-wallet signing. Save the printed results. Use the corresponding Foundry signing options for a hardware wallet or encrypted keystore.
4. Export `ROUND` as the printed winning round, plus `POOL_ACTIONS` and `REFERENCE_MARKET`. Run the trade stage, wait until the printed maturity, then run settlement.

   ```sh
   forge script script/RunDemo.s.sol:RunDemo --offline --disable-labels \
     --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" --broadcast --browser --slow \
     --sig 'trade(bool)' false
   forge script script/RunDemo.s.sol:RunDemo --offline --disable-labels \
     --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" --broadcast --browser --slow \
     --sig 'settleAndClaim(bool)' false
   ```

5. Set `ROUND` to the losing round and pass `true` to each stage. Allow a full 60-second reference window after its v3 trade before settling. Show the `TrialMoved`, `PositionFees`, `Settlement`, and `Claimed` logs and underlying demo USDC transfers. The amounts printed by the live run are authoritative.

To verify runtime without uploading private source, compare the deployed code to the optimized build artifact. Check immutable values separately through the corresponding contract getters.

```sh
python3 script/verify-runtime.py --rpc-url "$RPC_URL" out/RoundVault.sol/RoundVault.json "$ROUND"
```

This demo uses controlled market flow and freely mintable test assets. The comparison measures the unchanged position against realized swaps, including the effect of pool liquidity on execution. The bond covers a capped share of underperformance, and the LP remains exposed to market movements. A production deployment would need independent security review and economic validation of its reference market, settlement window and fee incentives.

- [Uniswap v4 deployments](https://developers.uniswap.org/docs/protocols/v4/deployments)
- [Uniswap v3 Unichain deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-unichain-deployments)
- [Foundry coverage](https://www.getfoundry.sh/reference/forge/coverage)
