# RangeBond architecture

RangeBond evaluates a curator’s change to a Uniswap v4 liquidity range. The vault owns two positions that start with the same ticks and budget. One position moves and the other keeps its original ticks. Both trade in the same pool and are valued at a common price when the round closes.

```mermaid
flowchart TD
    Factory["TrialFactory"] -->|Deploys and registers| Vault["RoundVault"]
    Factory -->|Deploys and binds| Hook["WarrantyHook"]
    Factory -->|Initializes| Core["Uniswap v4 PoolManager"]
    Wallets["Treasury and curator"] -->|Fund, move, claim| Vault
    Vault -->|Unlock and modify liquidity| Core
    Core -->|Liquidity callbacks| Hook
    Hook -->|Checks approved mutation| Vault
    Oracle["Uniswap v3 price adapter"] -->|60-second TWAP| Vault
```

- [TrialFactory](../src/TrialFactory.sol) validates the predicted CREATE2 hook address flags, deploys the vault and hook, and registers the pool with v4 core.
- [RoundVault](../src/RoundVault.sol) owns the benchmark and trial positions. Distinct salts separate their fees and inventory even while the initial ticks match. The vault reconciles the net currency deltas of each unlock and keeps the position inventories and escrows separately accounted.
- [WarrantyHook](../src/WarrantyHook.sol) enforces the vault’s exact approved liquidity mutation at the v4 callback boundary. Other LPs can manage their own positions and traders can swap. Donations revert.
- [UniswapReferencePrice](../src/UniswapReferencePrice.sol) consults a separate v3 pool. It checks observation age, history, and harmonic liquidity before valuing both positions at the same 60-second TWAP.

## Settlement

Once both deposits confirm, the curator can move the trial range once. The demo matures after 60 seconds. During the following 30 minutes, any wallet can settle. The vault closes the two positions and values the recovered tokens, including fees, and their unused inventory. The payment is 20% of the absolute difference, rounded down to the smallest USDC unit and capped at 100 demo USDC.

Outperformance pays the curator from the treasury reserve. Underperformance pays the treasury from the curator bond. Each role withdraws its own credit. Cancellation before the move and expiry after the settlement deadline return available balances with a zero performance payment.

[Website documentation](https://rangebond.vercel.app/?view=docs) · [Uniswap integration](../Uniswap.md) · [Deployed contracts, receipts, and reproduction](verification.md)
