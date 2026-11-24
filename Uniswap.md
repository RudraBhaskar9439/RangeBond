# How RangeBond uses Uniswap

RangeBond uses **Uniswap v4 for the trial and benchmark positions** and **Uniswap v3 for the independent settlement price**. Unichain Sepolia hosts both. The project is a UHI11 Performance & Strategy Hook because the curator’s payout depends on the realized performance of an actual v4 range change.

| Uniswap primitive | Where RangeBond uses it | What it made possible |
| --- | --- | --- |
| **v4 PoolManager and PoolKey** | [TrialFactory.sol](src/TrialFactory.sol) calls `initialize`. [RoundVault.sol](src/RoundVault.sol) uses the resulting pool identity, current price and liquidity operations. | One public pool per trial, with normal concentrated-liquidity trading and two benchmarkable positions. |
| **v4 hook permissions** | [WarrantyHook.sol](src/WarrantyHook.sol) implements `beforeInitialize`, `beforeAddLiquidity`, `beforeRemoveLiquidity` and `beforeDonate`. [TrialFactory.sol](src/TrialFactory.sol) uses CREATE2 and checks the address flags. | The hook binds the pool at initialization, checks the exact vault-authorized liquidity mutation at the pool boundary, and rejects donations. Traders can still swap and third-party LPs can add or remove their own liquidity. |
| **v4 salted position identities** | [RoundVault.sol](src/RoundVault.sol) uses distinct salts for the trial and benchmark, even when owner and initial ticks match. | Two separately tracked positions start under comparable conditions. After the move the original stays live, with its own proceeds and fees. |
| **v4 unlock and flash accounting** | [RoundVault.sol](src/RoundVault.sol) uses `unlockCallback` to seed both positions, burn and remint the trial, or close both. It resolves signed currency deltas through `take`, `sync` and `settle`. | The range move is atomic. The vault reconciles net token movements while keeping the two inventory ledgers separate. |
| **v4 BalanceDelta and fee reporting** | [RoundVault.sol](src/RoundVault.sol) reads `modifyLiquidity` deltas and emits `PositionFees` by sleeve. | The comparison tracks actual core accounting. A judge can check the fee total separately from the total marked position value. |
| **v4 StateView** | [network.js](web/src/network.js) reads `getSlot0` before constructing a demo swap limit. | The frontend can set a bounded swap price from current pool state. The demo router sends the swap through v4. |
| **v3 Factory and pool observations** | [UniswapReferencePrice.sol](src/UniswapReferencePrice.sol) verifies `getPool`, then checks the latest observation and calls `observe` for cumulative tick and liquidity data. | Both sleeves are valued at a single time-weighted reference derived from a separate market, with checks for age, usable history and harmonic liquidity. |
| **Unichain Sepolia deployments** | [DeployDemo.s.sol](script/DeployDemo.s.sol) addresses the official v4 PoolManager and v3 Factory. [network.js](web/src/network.js) points at chain 1301. | The experiment can be reviewed against public transactions on the same deployments the app uses. |

### Why these choices matter

- The benchmark executes against the same live v4 market as the curated range. No off-chain backtest supplies a counterfactual payout.
- The gate is at the v4 callback boundary. The vault and hook jointly enforce the action, while the liquidity and swap mechanics come from Uniswap core.
- Separate v3 observations give the comparison a common price. The reference has a 60-second window and checks market freshness and liquidity. The demo market still uses test assets and controlled liquidity, so this is functional testnet evidence.

### On-chain dependencies

| Contract | Unichain Sepolia address |
| --- | --- |
| Official Uniswap v4 PoolManager | [0x00B036B58a818B1BC34d502D3fE730Db729e62aC](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62aC) |
| Official Uniswap v4 StateView | [0xc199f1072a74d4e905aba1a84d9a45e2546b6222](https://sepolia.uniscan.xyz/address/0xc199f1072a74d4e905aba1a84d9a45e2546b6222) |
| Official Uniswap v3 Factory | [0x1F98431c8aD98523631AE4a59f267346ea31F984](https://sepolia.uniscan.xyz/address/0x1F98431c8aD98523631AE4a59f267346ea31F984) |
| RangeBond v3 reference pool | [0xd0d21c8372b4e1ec956f4dbe635c02996977dfd8](https://sepolia.uniscan.xyz/address/0xd0d21c8372b4e1ec956f4dbe635c02996977dfd8) |
| RangeBond v3 price adapter | [0x7417240495A6F8176e861dD22390E8597BB64851](https://sepolia.uniscan.xyz/address/0x7417240495A6F8176e861dD22390E8597BB64851) |

RangeBond calls core directly using vault-owned positions. A small project-owned router and v3 market wrapper stage swaps for the testnet demos. The vault applies the escrow and payout rules. [Testnet helpers](test/fixtures) · [Deployment and receipt evidence](docs/verification.md)

### Uniswap references

- [v4 architecture and flash accounting](https://developers.uniswap.org/docs/protocols/v4/concepts/architecture)
- [v4 hook callbacks and address flags](https://developers.uniswap.org/docs/protocols/v4/concepts/hooks)
- [v4 StateView guide](https://developers.uniswap.org/docs/protocols/v4/guides/state-view)
- [v3 price and liquidity observations](https://developers.uniswap.org/docs/protocols/v3/concepts/price-oracles)
- [v4 deployment addresses](https://developers.uniswap.org/docs/protocols/v4/deployments)
- [v3 Unichain deployment addresses](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-unichain-deployments)
