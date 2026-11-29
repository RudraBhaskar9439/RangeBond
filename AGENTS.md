# Working on RangeBond

RangeBond is a Unichain Sepolia prototype for bonded Uniswap v4 range trials. A treasury funds two matching positions, a curator moves one position, and the original stays live as the benchmark. Both positions are marked at the same Uniswap v3 reference price when the round settles.

## Start with the relevant path

| Change | Read first | Verify with |
| --- | --- | --- |
| Lifecycle, escrow, inventory or claims | [RoundVault](src/RoundVault.sol), [SettlementMath](src/SettlementMath.sol) and the [lifecycle](docs/architecture.md#settlement) | Funding, settlement, end-to-end and invariant suites in [test/](test/) |
| Hook permission bits or pool binding | [WarrantyHook](src/WarrantyHook.sol) and [TrialFactory](src/TrialFactory.sol) | [HookPermissions.t.sol](test/HookPermissions.t.sol) and [TrialFactory.t.sol](test/TrialFactory.t.sol) |
| Reference price, tick direction or token units | [UniswapReferencePrice](src/UniswapReferencePrice.sol) and the [Uniswap integration map](Uniswap.md) | [ReferenceAndMath.t.sol](test/ReferenceAndMath.t.sol) and [network.test.js](web/tests/network.test.js) |
| Wallet actions or contract reads | [network.js](web/src/network.js), [main.jsx](web/src/main.jsx) and [trial-actions.jsx](web/src/trial-actions.jsx) | UI and network tests, then the [local fork replay](docs/verification.md#replay-the-wallet-operations-on-a-fork) for integration changes |
| Market charts and recorded swaps | [market.js](web/src/market.js), [terminal.jsx](web/src/terminal.jsx) and the [market data notes](docs/verification.md#verify-market-chart-data) | Market and terminal tests in [web/tests/](web/tests/) |
| Deployments or published demo results | [Deployment addresses](README.md#deployment-addresses), [frontend network config](web/src/network.js) and [receipt data](web/src/proof.json) | [Public receipts and runtime verification](docs/verification.md#unichain-sepolia-receipts) |

## Protocol invariants

- The vault owns two v4 positions distinguished by salts. A range move changes the trial position only. Each sleeve keeps its own inventory and fee accounting.
- A vault liquidity operation must match the authorization checked by the bound hook. Finish each v4 unlock with zero unsettled currency deltas. Public swaps and third-party liquidity remain available.
- Use the same v3 reference quote and token units for both valuation paths. Settlement funds come from the applicable reserve or bond. Preserve permissionless settlement and expiry and the role-specific claim balances.
- Treat the demo token addresses, `PoolId` values and vault addresses as distinct types. New rounds are discoverable through `TrialCreated` and `isTrial`. The bootstrap examples are identified by the recorded proof data.

## Local checks

Install dependencies as shown in the [README](README.md#run-locally). Use the [CI workflow](.github/workflows/ci.yml) as the authoritative full suite. For code edits, confirm the relevant tests, formatting, and coverage gates pass. For address or result edits, check values against the public receipt or contract getter and label recorded examples as testnet evidence.
