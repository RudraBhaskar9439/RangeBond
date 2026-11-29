# Uniswap developer feedback

RangeBond was built for UHI11’s **Active Management & Curation** theme. We used Uniswap v4 to run a real range move against a live benchmark and Uniswap v3 to value both positions at settlement. The [integration map](Uniswap.md) links each protocol primitive to the code that uses it.

## What worked well

| Uniswap feature | How it helped RangeBond |
| --- | --- |
| **v4 liquidity callbacks** | We validated each vault-owned liquidity mutation at the pool boundary. Ordinary swaps and third-party liquidity stayed available on the same pool. [Hook tests](test/HookPermissions.t.sol) |
| **Position salts and flash accounting** | We held two positions at identical ticks under one vault, tracked their fees separately, and removed and reminted the trial position in one unlock. [Funding and move tests](test/FundingAndMove.t.sol) |
| **v3 observations** | A separate v3 pool supplied one time-weighted quote for both positions. The v3 Factory let us check pool identity, and v3’s tick and liquidity observations let us test freshness and liquidity requirements. [Reference tests](test/ReferenceAndMath.t.sol) |
| **Core deployments and StateView** | The public Unichain Sepolia contracts let us take the same workflow from Foundry tests to signed wallet transactions. The terminal reads v4 pool state and plots recorded swaps with explorer links. [Receipts](docs/verification.md#unichain-sepolia-receipts) |

## What would help the next hook team

| Friction we encountered | Suggested addition |
| --- | --- |
| Factory deployment and browser address prediction must agree on the CREATE2 deployer, salt encoding, init-code hash and permission bits. An address that worked during local setup could still differ under a different factory. | Extend the existing HookMiner deployment guide with one shared Solidity and TypeScript test vector for a factory-deployed hook. Print the predicted address, required flags and decoded low bits before a wallet signs. [Deployment guide](https://developers.uniswap.org/docs/protocols/v4/guides/hooks/hook-deployment) · [RangeBond factory](src/TrialFactory.sol) |
| Tick direction, currency order and signed deltas had to agree between v4, our demo swap adapter and the price shown in the UI. Our price-direction tests exercise both currency orderings. | Publish a flash-accounting example that reranges a vault-owned position and closes both sleeves in one unlock. Show the signs on principal and fee deltas, the resulting transfers, and the display price for each currency ordering. [Flash accounting](https://developers.uniswap.org/docs/protocols/v4/concepts/architecture) · [RangeBond tests](web/tests/network.test.js) |
| The demo v3 market needed recent observations, enough history and sufficient harmonic liquidity. A stale reference required a different user action from a rejected wallet request or a transaction whose receipt was still indexing. | Add a testnet reference-market recipe that provisions observations, demonstrates stale and thin markets, and connects the quote to a v4 hook application. Include a short example of stage-specific wallet error messages. [v3 price oracles](https://developers.uniswap.org/docs/protocols/v3/concepts/price-oracles) · [RangeBond adapter](src/UniswapReferencePrice.sol) |

The highest-priority addition for us would have been the shared HookMiner test vector. It would have provided a fast way to identify whether the constructor hash, factory address, salt, or permission mask was the first point of divergence.
