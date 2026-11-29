# RangeBond verification

All addresses in the [deployment registry](../README.md#deployment-addresses) use Unichain Sepolia. The [test evidence](../README.md#test-evidence) includes per-file coverage screenshots and the measured totals.

## Start with three claims

| Claim | Verification path |
| --- | --- |
| A curator can outperform the original range and earn the agreed share. | Read the curator-win comparison and payment in the [settlement receipt](https://sepolia.uniscan.xyz/tx/0x3a7472ab464768f9264a2c294f2de957cfcb6f3c906773d6a9298a4f9c7bb6ca). The payment is 12.938047 demo USDC. |
| Higher swap fees can still leave the treasury worse off on total marked value. | Inspect the `PositionFees` and `Settlement` logs in the [treasury-win receipt](https://sepolia.uniscan.xyz/tx/0x3288b095f5c07bcba8616341cd891548079cbd01ccc5a8316e41397d11eac850). The range change generated 50.792391 demo USDC in fees versus 33.220031, but the trial ended 78.560643 behind and paid the treasury 15.712128. |
| A user can create another trial against the same protocol deployments. | Follow `TrialCreated` in the [factory receipt](https://sepolia.uniscan.xyz/tx/0xd47da64dfb8cf2b8eb39ef19df3dfe5d91d6c7ebc859268d0195142c05f9f21e) to its distinct hook, pool ID and vault. Then inspect its [settlement](https://sepolia.uniscan.xyz/tx/0x9a9cbb449e0d99adcf350e9ce29c3a8ea8357315794b276d55f6c87ee6c217ac). |

All amounts in the [JSON evidence file](../web/src/proof.json) are decimal strings in demo USDC. Transaction hashes, vaults and hooks are provided for independent verification. The payment is the integer-floor result of `min(abs(trialValue - benchmarkValue) * 2000 / 10000, 100e6)` with amounts expressed in six-decimal USDC units.

## Unichain Sepolia receipts

| Trial | Hook | Vault | Move | Settle | Claim |
| --- | --- | --- | --- | --- | --- |
| Curator earned | [Hook](https://sepolia.uniscan.xyz/address/0xbDB7223AEa9a47dD781e694d29fbFC0B3Cc1EA20) | [Vault](https://sepolia.uniscan.xyz/address/0xc546C8FE20A3b9A8D1C9E8946513EfEC3d2Fd3dD) | [Move](https://sepolia.uniscan.xyz/tx/0x8088c075d5346bf4d84ffc1194a9baedf012b96189e5bd6bdc39daa2a9e1ec46) | [Settle](https://sepolia.uniscan.xyz/tx/0x3a7472ab464768f9264a2c294f2de957cfcb6f3c906773d6a9298a4f9c7bb6ca) | [Curator claim](https://sepolia.uniscan.xyz/tx/0x2f19bb9854ce93f725361067db754b1381e4623d565b3410cbfe983eeaab3f4e) |
| Treasury claimed | [Hook](https://sepolia.uniscan.xyz/address/0xE37309c92A8B9EDA0D523CBAda0D9f5F12252a20) | [Vault](https://sepolia.uniscan.xyz/address/0xAE4eA57CBe90C76915527d02481C3Fb0d5C6EaeE) | [Move](https://sepolia.uniscan.xyz/tx/0xe7962453ff20e22d4906c10aafae58383e8094c228329799421480a9d6fa47a8) | [Settle](https://sepolia.uniscan.xyz/tx/0x3288b095f5c07bcba8616341cd891548079cbd01ccc5a8316e41397d11eac850) | [Treasury claim](https://sepolia.uniscan.xyz/tx/0x500dd8583f5dde81cabcdce5a52fd783b2c50f84577b826469d76d163a3a4c59) |
| Factory-created | [Hook](https://sepolia.uniscan.xyz/address/0x256E2e9593BfEAD9c735B9277Cb984eEEe0Dea20) | [Vault](https://sepolia.uniscan.xyz/address/0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8) | [Move](https://sepolia.uniscan.xyz/tx/0x8e6d398dc65e21418875719d61d12f2a6cfd42f0929d960d1bc943ce842b61fb) | [Settle](https://sepolia.uniscan.xyz/tx/0x9a9cbb449e0d99adcf350e9ce29c3a8ea8357315794b276d55f6c87ee6c217ac) | [Treasury](https://sepolia.uniscan.xyz/tx/0x4bfe0202d142bf5658df99fa635ff0293c4439d49843bd8582bee0bb6b9b7c84) · [Curator](https://sepolia.uniscan.xyz/tx/0x68c13e2b37c72c1ab908e57fcf09a03cb16acd23c30dcf63af3c2718f57f795f) |

The factory-created round paid the curator **1.577076 demo USDC** and both claim balances reached zero. The app's transaction code exercised creation, funding, trading, the reference refresh, settlement and treasury withdrawal. A separate on-chain demo curator actor funded, moved and claimed. The fork replay below exercises the two roles as independent accounts. [Factory deployment](https://sepolia.uniscan.xyz/tx/0x3c9765f38cb4fa08e2b9cb22e2736323dd6c7ea86d0de109023786d9f840c99e) · [Factory-created round in the app](https://rangebond.vercel.app/?round=0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8)

The submission walkthrough created a separate vault and paid the curator **0.633470 demo USDC**. The claim transferred **100.633470**, including the bond. The earlier walkthrough settled successfully with zero performance payment. [Walkthrough creation](https://sepolia.uniscan.xyz/tx/0x192c66df0969802d6b48f8ac0cf02d3a4a78315af70387715d6bab097e5cc585) · [Walkthrough claim](https://sepolia.uniscan.xyz/tx/0x298c1d1b59f5344ea1c3585b1de28d5651db3ab9ba9bf4020735fbdd2e2fbc1b) · [Earlier settlement](https://sepolia.uniscan.xyz/tx/0x4e7e66a0eb3f893d0d018cf7983907ee82c1550be039c54d7f70cee995a951fc)

### Read the deployed state

```sh
RPC_URL=https://sepolia.unichain.org
VAULT=0xaB6Eb6dDd5E1Eb4Fa8Af9801ca7e9A404F0EfBD8

cast call "$VAULT" 'phase()(uint8)' --rpc-url "$RPC_URL"
cast call "$VAULT" 'comparison()(uint256,uint256,uint256,bool,uint256)' --rpc-url "$RPC_URL"
cast call "$VAULT" 'curatorCredit()(uint256)' --rpc-url "$RPC_URL"
cast call "$VAULT" 'treasuryCredit0()(uint256)' --rpc-url "$RPC_URL"
cast call "$VAULT" 'treasuryCredit1()(uint256)' --rpc-url "$RPC_URL"

forge build
python3 script/verify-runtime.py --rpc-url "$RPC_URL" out/RoundVault.sol/RoundVault.json "$VAULT"
```

Expected values for this vault are phase `3` (Settled), a payment of `1577076` base units, and three zero credit balances. Runtime verification compares deployed bytecode with the local build and checks immutable addresses through getters. The two preset demos, first factory trial and factory were independently matched against deployed runtime. [Runtime verifier](../script/verify-runtime.py)

## Verify locally

The [README](../README.md#run-locally) installs the pinned dependencies. The Solidity tests use the upstream core contracts locally, including real swap and flash-accounting flows. Fuzz tests cover symmetric capped payouts. The stateful invariant test runs 128 sequences at depth 30 to check solvency and terminal phases.

| Feature | Verification |
| --- | --- |
| Factory, CREATE2 address bits, and vault registration | [TrialFactory.t.sol](../test/TrialFactory.t.sol) |
| Bound pool, donation rejection, mutation checks, and public liquidity | [HookPermissions.t.sol](../test/HookPermissions.t.sol) |
| Matched deposits, approvals, phase gates and atomic rollback | [FundingAndMove.t.sol](../test/FundingAndMove.t.sol) |
| Tick ordering, decimal units, stale reference and payout math | [ReferenceAndMath.t.sol](../test/ReferenceAndMath.t.sol) |
| Both payout directions, cancellation, expiry and claims | [Settlement.t.sol](../test/Settlement.t.sol) · [EndToEnd.t.sol](../test/EndToEnd.t.sol) |
| Solvency and single terminal transition | [RoundInvariant.t.sol](../test/RoundInvariant.t.sol) |

### Frontend controls

| Control | Verified behavior |
| --- | --- |
| Homepage navigation, recorded market preview, **Launch terminal**, result links, FAQ | The market preview switches between the two recorded swap histories, settlement results and vault links. Visitors can expand questions, enter the terminal or view a settlement receipt. The homepage makes no RPC requests. |
| Home, **Terminal**, **New trial**, **Create trial**, **Back to rounds** | Expected view, selection and accessible navigation. |
| **Curator earns**, **Treasury claims**, saved trial buttons, **Open** | Correct trial values and URL, invalid input and unknown vaults reported, imported vault shown as the current selection. |
| **Refresh round**, **Copy trial link** | Fresh data restores controls after an RPC error. Copy produces a round-specific URL and exposes a selectable fallback if the clipboard fails. |
| **1s**, **5s**, **15s**, **1m**, **Candles**, **Line** | Rebucket and display recorded or recent v4 swaps, retain the same quote volume, and show crosshair values and receipt links. |
| **Positions**, **On-chain history** | Switch between the range comparison and transaction receipts for recorded demo trials. |
| **Connect wallet**, **Connect to manage trial**, connected wallet button | Account selection, chain add/switch handling, disconnect, wallet changes and declined requests. |
| **Create on Unichain** | Validates the separate curator, predicts the hook, registers the vault, and preserves the receipt link. |
| **Fund treasury**, **Post curator bond**, **Move trial range** | Role gates, exact token approvals and phase progression. |
| **Push WETH price up/down**, **Refresh reference price** | Correct price direction for either currency ordering, bounded swaps, separate reference market. |
| **Settle trial**, **Cancel trial**, **Close expired trial**, **Claim funds** | Settlement stays visible above the chart with a phase-specific explanation. Available actions follow the settlement window and wallet role. |
| **Docs**, vault links, settlement and activity links | Docs opens the guided architecture, lifecycle and settlement math. Receipt links point to the displayed trial’s explorer records. |

The [UI tests](../web/tests/app.test.jsx) exercise the rendered controls with a mock wallet and RPC. The [network tests](../web/tests/network.test.js) verify request construction and failure handling. The [fork replay](../web/tests/fork-smoke.mjs) uses the application’s transaction code with independent unlocked local accounts and forked Uniswap state. Production wallet confirmation screens depend on the user’s wallet extension.

### Verify market chart data

The price chart uses `Swap.sqrtPriceX96` (the pool price after each swap). For active buckets, the preceding close is the opening price. The recorded demos seed the first opening price from the previous block's `StateView`. The recent feed starts from its first observed price. Idle intervals appear as gaps, with long gaps compressed. Volume is the absolute USDC delta, and tape execution price divides the USDC amount by the WETH amount. Each trade links to its transaction. The current vault feed polls the most recent 1,800 blocks on Unichain Sepolia.

Rebuild the [recorded market data](../web/src/market-archive.json) against the public RPC. The expected counts are 17 swaps for the curator win, 6 for the treasury win, and 1 for the factory-created trial.

```sh
node web/tests/export-market.mjs
```

Market conversion and aggregation are tested in [market.test.js](../web/tests/market.test.js). Data updates, interval changes, display modes and empty or failed feeds are tested in [terminal.test.jsx](../web/tests/terminal.test.jsx).

### Replay the wallet operations on a fork

Start a disposable fork that includes the factory. Every write in this replay goes to loopback.

```sh
anvil --fork-url https://sepolia.unichain.org --fork-block-number 68648910 --chain-id 1301 --port 18556
```

Run the replay in another terminal from the repository root.

```sh
node web/tests/fork-smoke.mjs
```

The replay creates independent trials for settlement, cancellation and expiry. It checks WETH price direction, settlement and both claims against core, uses a third account for permissionless settlement and expiry, and advances time on the local fork.

### Optional public-demo redeployment

[`DeployDemo`](../script/DeployDemo.s.sol) creates demo assets, the v3 reference market and two funded v4 rounds. [`RunDemo`](../script/RunDemo.s.sol) stages the price and volume scenarios. Use a testnet signer and preflight before broadcasting.

```sh
forge script script/DeployDemo.s.sol:DeployDemo --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" -vv
```

For public writes use Foundry’s browser-wallet signing option with `--broadcast --browser --slow`, then export `ROUND`, `POOL_ACTIONS` and `REFERENCE_MARKET` from the deployment. Pass `false` to the following calls for the curator-win path and `true` for the treasury-win path. Wait for maturity before settling and allow a full observation window after the reference market trade.

```sh
forge script script/RunDemo.s.sol:RunDemo --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" --broadcast --browser --slow --sig 'trade(bool)' false
forge script script/RunDemo.s.sol:RunDemo --rpc-url "$RPC_URL" --sender "$DEMO_SENDER" --broadcast --browser --slow --sig 'settleAndClaim(bool)' false
```
