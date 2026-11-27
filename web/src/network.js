import {
  BaseError, ResourceNotFoundRpcError, createPublicClient, createWalletClient, custom, decodeEventLog, encodePacked, getCreate2Address,
  http, keccak256, parseAbi, parseAbiItem
} from 'viem';
import { unichainSepolia } from 'viem/chains';

export const EXPLORER = 'https://sepolia.uniscan.xyz';
export const CONFIG = {
  factory: '0x0fbc8ac333a3b128335a43de33942a4d6edc1d8f',
  manager: '0x00b036b58a818b1bc34d502d3fe730db729e62ac',
  stateView: '0xc199f1072a74d4e905aba1a84d9a45e2546b6222',
  weth: '0x994b571875071ec6b4708a75ed1f9c941c3fb02e',
  usdc: '0x175aa3f142ff40cddeccfb8218deb353a6047ff1',
  referenceMarket: '0xfb46399b84b3bda06e7586c9f6e0f57eec4e8980',
  referencePool: '0xd0d21c8372b4e1ec956f4dbe635c02996977dfd8',
  referencePrice: '0x7417240495a6f8176e861dd22390e8597bb64851',
  poolActions: '0xc6f0643b293e0cf0d2465790b180b82a4392f354'
};

const referenceAbi = parseAbi([
  'function quote() view returns (uint256)',
  'function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8,bool)',
  'function swap(bool zeroForOne,int256 input,uint160 limit)'
]);

const factoryAbi = parseAbi([
  'function hookInitCodeHash() view returns (bytes32)',
  'function isTrial(address vault) view returns (bool)',
  'function createTrial(address curator,uint256 candidate) returns (address)',
  'function sqrtAtTick(int24 tick) pure returns (uint160)',
  'event TrialCreated(address indexed treasury,address indexed curator,address vault,address hook,bytes32 poolId)'
]);

const tokenAbi = parseAbi([
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner,address spender) view returns (uint256)',
  'function mint(address to,uint256 amount)',
  'function approve(address spender,uint256 amount) returns (bool)'
]);

const vaultAbi = parseAbi([
  'function phase() view returns (uint8)',
  'function treasury() view returns (address)',
  'function curator() view returns (address)',
  'function treasuryFunded() view returns (bool)',
  'function bondFunded() view returns (bool)',
  'function wethIs0() view returns (bool)',
  'function poolId() view returns (bytes32)',
  'function maturity() view returns (uint256)',
  'function settlementDeadline() view returns (uint256)',
  'function comparison() view returns (uint256,uint256,uint256,bool,uint256)',
  'function terms() view returns (int24,int24,int24,int24,uint128,uint128,uint128,uint16,uint32,uint32)',
  'function poolKey() view returns (address,address,uint24,int24,address)',
  'function treasuryCredit0() view returns (uint256)',
  'function treasuryCredit1() view returns (uint256)',
  'function curatorCredit() view returns (uint256)',
  'function fundTreasury(uint128 per0,uint128 per1)',
  'function fundBond()',
  'function start(int24 lower,int24 upper,uint128 liquidity)',
  'function cancel()',
  'function settle()',
  'function expire()',
  'function claim()'
]);

const slotAbi = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160,int24,uint24,uint24)'
]);

const swapAbi = [parseAbiItem(
  'function swap((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) key,bool zeroForOne,uint256 input,uint160 limit) returns (int256)'
)];

export const chain = unichainSepolia;
const client = createPublicClient({ chain, transport: http('https://sepolia.unichain.org', { timeout: 14000, retryCount: 1, batch: true }) });

const isUnavailable = error =>
  error instanceof BaseError && Boolean(error.walk(cause => cause instanceof ResourceNotFoundRpcError));

async function retryLookup(request, unavailableMessage) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (!isUnavailable(error)) throw error;
      if (attempt === 5) throw new Error(unavailableMessage, { cause: error });
      await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
}

// Keep an explicit block across retries so a lagging node cannot hide a confirmed approval.
const readState = (blockNumber, request) => retryLookup(request, blockNumber === undefined
  ? 'Unichain Sepolia could not load the current contract state. Wait a few seconds and retry this action.'
  : 'Unichain Sepolia is still indexing the last confirmed transaction. Wait a few seconds and retry this action.');

const read = (address, abi, functionName, args = [], blockNumber) =>
  readState(blockNumber, () => client.readContract({ address, abi, functionName, args, blockNumber }));
export const blockTime = async () => Number((await client.getBlock()).timestamp);

export async function connect(provider) {
  if (!provider) throw Error('Open this app in a browser with an Ethereum wallet.');
  const wallet = createWalletClient({ chain, transport: custom(provider) });
  const [account] = await wallet.requestAddresses();
  if (!account) throw Error('Select an account in your wallet.');
  if (await wallet.getChainId() !== chain.id) {
    try {
      await wallet.switchChain({ id: chain.id });
    } catch (error) {
      if (error.code !== 4902 && error.cause?.code !== 4902) throw error;
      await wallet.addChain({ chain });
      await wallet.switchChain({ id: chain.id });
    }
  }
  return { wallet, account, provider };
}

export async function readRound(address, knownDemo) {
  if (!knownDemo && !await read(CONFIG.factory, factoryAbi, 'isTrial', [address])) {
    throw Error('This vault was not created by the RangeBond factory.');
  }

  const names = [
    'phase', 'treasury', 'curator', 'treasuryFunded', 'bondFunded', 'wethIs0', 'poolId',
    'maturity', 'settlementDeadline', 'comparison', 'terms', 'poolKey',
    'treasuryCredit0', 'treasuryCredit1', 'curatorCredit'
  ];
  const [
    phase, treasury, curator, treasuryFunded, bondFunded, wethIs0, poolId, maturity, deadline,
    [quote, trialValue, benchmarkValue, curatorEarns, payment], terms, pool,
    credit0, credit1, curatorCredit
  ] = await Promise.all(names.map(name => read(address, vaultAbi, name)));
  return {
    address, phase, treasury, curator, treasuryFunded, bondFunded, wethIs0, poolId,
    maturity: Number(maturity), deadline: Number(deadline), quote, trialValue, benchmarkValue, curatorEarns, payment,
    terms, pool, treasuryCredit: credit0 + credit1, curatorCredit
  };
}

async function write(session, onProgress, label, address, abi, functionName, args = [], blockNumber) {
  onProgress(`${label} · checking on Sepolia`);
  const { request: { blockNumber: _simulationBlock, ...request } } = await readState(blockNumber,
    () => client.simulateContract({ account: session.account, address, abi, functionName, args, blockNumber }));
  onProgress(`${label} · review in your wallet`);
  let hash;
  try {
    hash = await session.wallet.writeContract(request);
  } catch (error) {
    if (!isUnavailable(error)) throw error;
    throw new Error(`${label}: your wallet could not confirm submission. Check your wallet activity before retrying.`, { cause: error });
  }
  onProgress(`${label} · confirming on Sepolia`, hash);
  const deadline = Date.now() + 120_000;
  const receipt = await retryLookup(
    () => client.waitForTransactionReceipt({ hash, timeout: Math.max(1, deadline - Date.now()) }),
    `${label} was submitted. Sepolia has not returned its receipt. Check the submitted transaction before retrying.`
  );
  if (receipt.status !== 'success') throw Error(`${label} reverted on chain.`);
  return receipt;
}

export async function createTrial(session, curator, onProgress) {
  onProgress('Finding a v4 hook address');
  const initCodeHash = await read(CONFIG.factory, factoryAbi, 'hookInitCodeHash');
  const seed = BigInt(Date.now()) * 100_000n;
  for (let step = 0n; step < 200_000n; step++) {
    const candidate = seed + step;
    const salt = keccak256(encodePacked(['address', 'uint256'], [session.account, candidate]));
    const predicted = getCreate2Address({ from: CONFIG.factory, salt, bytecodeHash: initCodeHash });
    if ((BigInt(predicted) & 0x3fffn) !== 0x2a20n) continue;
    if (await client.getCode({ address: predicted })) continue;
    const receipt = await write(session, onProgress, 'Create trial', CONFIG.factory, factoryAbi, 'createTrial', [curator, candidate]);
    const event = receipt.logs.find(log => log.address.toLowerCase() === CONFIG.factory.toLowerCase());
    return decodeEventLog({ abi: factoryAbi, ...event }).args.vault;
  }
  throw Error('A valid hook address was not found. Try again.');
}

const budgets = { weth: 15n * 10n ** 18n, usdc: 50_000n * 10n ** 6n };

async function enableToken(session, onProgress, token, label, spender, amount, blockNumber) {
  // A load-balanced RPC can serve an older latest block after a confirmed write.
  // Pin dependent checks to the mined block that includes the latest prerequisite.
  const balance = await read(token, tokenAbi, 'balanceOf', [session.account], blockNumber);
  if (balance < amount) {
    const receipt = await write(session, onProgress, `Mint demo ${label}`, token, tokenAbi, 'mint',
      [session.account, amount - balance], blockNumber);
    blockNumber = receipt.blockNumber;
  }
  const allowance = await read(token, tokenAbi, 'allowance', [session.account, spender], blockNumber);
  if (allowance < amount) {
    const receipt = await write(session, onProgress, `Approve demo ${label}`, token, tokenAbi, 'approve',
      [spender, amount], blockNumber);
    blockNumber = receipt.blockNumber;
  }
  return blockNumber;
}

export async function performAction(action, round, session, onProgress, targetTick) {
  const vault = (fn, args = [], blockNumber) =>
    write(session, onProgress, labels[action], round.address, vaultAbi, fn, args, blockNumber);
  const center = (round.terms[0] + round.terms[1]) / 2;
  const cap = round.terms[6];
  if (action === 'fundTreasury') {
    const wethBlock = await enableToken(session, onProgress, CONFIG.weth, 'WETH', round.address, 2n * budgets.weth);
    const usdcBlock = await enableToken(session, onProgress, CONFIG.usdc, 'USDC', round.address, 2n * budgets.usdc + cap, wethBlock);
    return vault('fundTreasury', round.wethIs0 ? [budgets.weth, budgets.usdc] : [budgets.usdc, budgets.weth], usdcBlock);
  }
  if (action === 'fundBond') {
    const block = await enableToken(session, onProgress, CONFIG.usdc, 'USDC', round.address, cap);
    return vault('fundBond', [], block);
  }
  if (action === 'start') return vault('start', [center - 300, center + 300, 2n * round.terms[4]]);
  if (action === 'refreshQuote') {
    const [, tick] = await read(CONFIG.referencePool, referenceAbi, 'slot0');
    const down = tick >= 200280;
    const limit = await read(CONFIG.factory, factoryAbi, 'sqrtAtTick', [tick + (down ? -60 : 60)]);
    const input = down ? 200_000n * 10n ** 6n : 100n * 10n ** 18n;
    const block = await enableToken(session, onProgress, down ? CONFIG.usdc : CONFIG.weth, down ? 'USDC' : 'WETH',
      CONFIG.referenceMarket, input);
    return write(session, onProgress, labels[action], CONFIG.referenceMarket, referenceAbi, 'swap', [down, input, limit], block);
  }
  if (action === 'tradeUp' || action === 'tradeDown') {
    const [, current] = await read(CONFIG.stateView, slotAbi, 'getSlot0', [round.poolId]);
    // Tick price is token1 per token0. WETH in token1 inverts the USD direction.
    const tickFalls = (action === 'tradeDown') === round.wethIs0;
    const target = targetTick(current, center, tickFalls ? 'down' : 'up');
    if (tickFalls ? target >= current : target <= current) throw Error('The pool is at this demo’s price limit. Try the other direction.');
    const limit = await read(CONFIG.factory, factoryAbi, 'sqrtAtTick', [target]);
    const [currency0, currency1, fee, tickSpacing, hooks] = round.pool;
    const token = tickFalls ? currency0 : currency1;
    const isUsdc = token.toLowerCase() === CONFIG.usdc;
    const input = isUsdc ? 200_000n * 10n ** 6n : 100n * 10n ** 18n;
    const block = await enableToken(session, onProgress, token, isUsdc ? 'USDC' : 'WETH', CONFIG.poolActions, input);
    return write(session, onProgress, labels[action], CONFIG.poolActions, swapAbi, 'swap',
      [{ currency0, currency1, fee, tickSpacing, hooks }, tickFalls, input, limit], block);
  }
  return vault(action);
}

export const labels = {
  fundTreasury: 'Fund treasury',
  fundBond: 'Post curator bond',
  start: 'Move trial range',
  settle: 'Settle trial',
  expire: 'Close expired trial',
  cancel: 'Cancel trial',
  claim: 'Claim funds',
  refreshQuote: 'Refresh reference price',
  tradeUp: 'Push WETH price up',
  tradeDown: 'Push WETH price down'
};
