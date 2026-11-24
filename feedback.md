# Feedback for Uniswap developers

This feedback comes from implementing and testing RangeBond, a UHI11 project that compares a curator’s v4 range change with an unchanged position and pays from a capped bond or reward reserve.

## What worked well

| Uniswap feature | How it helped this build |
| --- | --- |
| **v4 liquidity callbacks** | We could check each vault mutation where the pool processes it and keep ordinary swaps and other LP positions open. That let us add a rule around the vault without writing a separate AMM. [Hook permissions tests](test/HookPermissions.t.sol) |
| **Position salts and flash accounting** | The vault could own two positions starting at identical ticks, track them individually, and replace only one within the same unlock. [Funding and move tests](test/FundingAndMove.t.sol) |
| **v3 observations** | The v3 market exposed the tick and liquidity data required to mark both positions consistently. We could verify the reference market through its Factory and rehearse bad observations and recovery in tests. [Reference tests](test/ReferenceAndMath.t.sol) |
| **Core deployments and StateView** | Public contracts made it possible to replace the local pool manager with the actual Sepolia deployment and carry the same flow into a wallet UI. [Deployment and receipts](docs/verification.md) |

## Documentation and tooling ideas

| Friction in RangeBond | Suggested improvement |
| --- | --- |
| The hook factory and frontend each need to agree on the CREATE2 salt, constructor hash and low-bit permissions. A mismatch first shows up as an unusable address or a revert. | Publish a factory and browser HookMiner walkthrough with one shared test vector. Include the deployer, salt, init-code hash, expected address and decoded permission flags. |
| Signed deltas, fee deltas and token ordering have to agree across the vault, trade adapter and UI. We found that a UI price label could point in the opposite direction when WETH sorted into token1. | Add a runnable example that closes or reranges two vault-owned positions in one unlock. Show both currency orderings, explicit balance signs, and the displayed human price beside the raw tick direction. |
| A small testnet v3 pool needs enough observation history, recent activity and liquidity for a time-weighted quote. The engineering work includes bootstrapping that history and showing a useful retry path when the quote is stale. | Add an end-to-end recipe that creates a v3 reference market, prepares observation history, tests stale and thin markets, and consumes the quote from a v4 strategy contract. |

The most useful addition for another hook team would be a runnable core-to-frontend example with verified permission bits, an atomic range move, and wallet errors annotated by lifecycle stage. RangeBond exercised those pieces together. Its receipts show how an application can turn them into a concrete strategy accountability mechanism on Uniswap.
