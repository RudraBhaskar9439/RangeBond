import { beforeEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  skipSaltHash: false,
  readContract: vi.fn(), simulateContract: vi.fn(), getCode: vi.fn(),
  receipt: vi.fn(), getBlock: vi.fn(), getCreate2: vi.fn(),
  requestAddresses: vi.fn(), getChainId: vi.fn(), switchChain: vi.fn(), addChain: vi.fn(), writeContract: vi.fn()
}));

vi.mock('viem', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    createPublicClient: () => ({
      readContract: mock.readContract, simulateContract: mock.simulateContract,
      getCode: mock.getCode, waitForTransactionReceipt: mock.receipt, getBlock: mock.getBlock
    }),
    encodePacked: (...args) => mock.skipSaltHash ? hash : actual.encodePacked(...args),
    keccak256: (...args) => mock.skipSaltHash ? hash : actual.keccak256(...args),
    getCreate2Address: (...args) => mock.getCreate2(...args),
    createWalletClient: () => mock,
  };
});

import { BaseError, ResourceNotFoundRpcError, encodeAbiParameters, encodeEventTopics, parseAbiItem } from 'viem';
import { blockTime, CONFIG, connect, createTrial, performAction, readRound } from '../src/network.js';
import { targetTick } from '../src/model.js';

const treasury = '0x0000000000000000000000000000000000000011';
const curator = '0x0000000000000000000000000000000000000022';
const vault = '0x0000000000000000000000000000000000000033';
const hook = '0x0000000000000000000000000000000000002a20';
const hash = '0x' + 'ab'.repeat(32);
const terms = [-600, 600, -1440, 1440, 5n, 5n, 100000000n, 2000, 60, 1800];
const base = { address: vault, terms, pool: [CONFIG.usdc, CONFIG.weth, 3000, 60, hook], poolId: hash, wethIs0: false };
const session = { account: treasury, wallet: mock };
const progress = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  mock.skipSaltHash = false;
  mock.getChainId.mockResolvedValue(1301);
  mock.requestAddresses.mockResolvedValue([treasury]);
  mock.writeContract.mockResolvedValue(hash);
  mock.simulateContract.mockImplementation(async request => ({ request }));
  mock.receipt.mockResolvedValue({ status: 'success', blockNumber: 100n, logs: [] });
  mock.getCode.mockResolvedValue(undefined);
  mock.readContract.mockImplementation(async ({functionName}) => {
    const values = {
      phase: 3, treasury, curator, treasuryFunded: true, bondFunded: true, wethIs0: false,
      isTrial: true, poolId: hash, maturity: 60n, settlementDeadline: 120n,
      comparison: [2000000000n, 100n, 200n, false, 20n], terms, poolKey: base.pool,
      treasuryCredit0: 0n, treasuryCredit1: 0n, curatorCredit: 0n, balanceOf: 0n, allowance: 0n,
      hookInitCodeHash: hash, getSlot0: [1n, 0, 0, 3000], slot0: [1n, 200300, 0, 2, 2, 0, true],
      sqrtAtTick: 123n
    };
    return values[functionName];
  });
});

it('connects, switches networks, and adds the chain if needed', async () => {
  const wallet = { request() {} };
  await expect(connect(null)).rejects.toThrow('Ethereum wallet');
  mock.requestAddresses.mockResolvedValueOnce([]);
  await expect(connect(wallet)).rejects.toThrow('Select an account');
  expect((await connect(wallet)).account).toBe(treasury);
  mock.getChainId.mockResolvedValue(1);
  await connect(wallet);
  expect(mock.switchChain).toHaveBeenCalledWith({id:1301});
  mock.switchChain.mockRejectedValueOnce({code:4902});
  await connect(wallet);
  mock.switchChain.mockRejectedValueOnce({cause:{code:4902}});
  await connect(wallet);
  expect(mock.addChain).toHaveBeenCalledTimes(2);
  mock.switchChain.mockRejectedValueOnce(new Error('Denied'));
  await expect(connect(wallet)).rejects.toThrow('Denied');
});

it('reads registered rounds and rejects unsupported vaults', async () => {
  expect(await readRound(vault, false)).toMatchObject({ phase: 3, curator, payment: 20n, treasuryCredit: 0n });
  expect(await readRound(vault, true)).toMatchObject({ deadline: 120 });
  mock.readContract.mockResolvedValueOnce(false);
  await expect(readRound(vault, false)).rejects.toThrow('was not created');
  mock.getBlock.mockResolvedValue({ timestamp:120n });
  expect(await blockTime()).toBe(120);
});

it('skips invalid and occupied hook addresses, then decodes the factory receipt', async () => {
  const abiEvent = parseAbiItem('event TrialCreated(address indexed treasury,address indexed curator,address vault,address hook,bytes32 poolId)');
  const topics = encodeEventTopics({abi:[abiEvent],eventName:'TrialCreated',args:{treasury,curator}});
  const data = encodeAbiParameters([{type:'address'},{type:'address'},{type:'bytes32'}],[vault,hook,hash]);
  mock.getCreate2.mockReturnValueOnce(treasury).mockReturnValue(hook);
  mock.getCode.mockResolvedValueOnce('0xabcdef');
  mock.receipt.mockResolvedValue({
    status:'success', logs:[{address:vault, topics, data},{address:CONFIG.factory,topics,data}]
  });
  expect(await createTrial(session,curator,progress)).toBe(vault);
  expect(mock.getCode).toHaveBeenCalledTimes(2);
  expect(mock.simulateContract).toHaveBeenCalledWith(expect.objectContaining({functionName:'createTrial'}));
  expect(progress).toHaveBeenCalledWith(expect.stringContaining('confirming'), hash);
});

it('fails safely if no hook address is found', async () => {
  // Keep the real candidate limit without repeatedly hashing a forced miss.
  mock.skipSaltHash = true;
  mock.getCreate2.mockReturnValue(treasury);
  await expect(createTrial(session,curator,progress)).rejects.toThrow('not found');
  expect(mock.getCreate2).toHaveBeenCalledTimes(200_000);
  expect(mock.writeContract).not.toHaveBeenCalled();
});

it('mints budgets and approves only the required amount before funding escrow', async () => {
  for (const blockNumber of [100n, 101n, 102n, 103n]) {
    mock.receipt.mockResolvedValueOnce({ status: 'success', blockNumber });
  }
  await performAction('fundTreasury', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.calls.map(([req])=>req.functionName)).toEqual(['mint','approve','mint','approve','fundTreasury']);
  expect(mock.simulateContract.mock.lastCall[0].args[0]).toBe(50_000_000000n);
  expect(mock.simulateContract.mock.calls.map(([req])=>req.blockNumber)).toEqual([undefined, 100n, 101n, 102n, 103n]);
  expect(mock.readContract.mock.calls.map(([req])=>req.blockNumber)).toEqual([undefined, 100n, 101n, 102n]);
  expect(mock.writeContract.mock.lastCall[0]).not.toHaveProperty('blockNumber');
  mock.readContract.mockResolvedValue(10n ** 30n);
  mock.simulateContract.mockClear();
  await performAction('fundTreasury', { ...base, wethIs0:true }, session, progress, targetTick);
  expect(mock.simulateContract.mock.calls.map(([req])=>req.functionName)).toEqual(['fundTreasury']);
  expect(mock.simulateContract.mock.lastCall[0].args[0]).toBe(15n * 10n ** 18n);
  await performAction('fundBond', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].functionName).toBe('fundBond');
});

it('uses a freshly confirmed USDC approval even if latest would fail the funding preflight', async () => {
  mock.readContract.mockResolvedValueOnce(30n * 10n**18n)
    .mockResolvedValueOnce(30n * 10n**18n)
    .mockResolvedValueOnce(100_100n * 10n**6n)
    .mockResolvedValueOnce(0n);
  const approvalBlock = 68660998n;
  mock.receipt.mockResolvedValueOnce({ status: 'success', blockNumber: approvalBlock });
  mock.simulateContract.mockImplementation(async request => {
    if (request.functionName === 'fundTreasury' && request.blockNumber !== approvalBlock) {
      throw Error('TRANSFER_FROM_FAILED');
    }
    return { request };
  });
  await performAction('fundTreasury', base, session, progress, targetTick);
  expect(mock.writeContract.mock.calls.map(([req]) => req.functionName)).toEqual(['approve','fundTreasury']);
  expect(mock.writeContract.mock.lastCall[0]).not.toHaveProperty('blockNumber');
});

const missingBlock = () => new BaseError('A contract call failed', {
  cause: new ResourceNotFoundRpcError(Error('block not found'))
});

it('retries indexing delays after the curator mint and approval without submitting duplicate transactions', async () => {
  mock.readContract.mockResolvedValueOnce(0n).mockRejectedValueOnce(missingBlock()).mockResolvedValueOnce(0n);
  mock.receipt.mockResolvedValueOnce({ status: 'success', blockNumber: 101n })
    .mockResolvedValueOnce({ status: 'success', blockNumber: 102n });
  mock.simulateContract.mockImplementation(async request => {
    if (request.functionName === 'fundBond' && mock.simulateContract.mock.calls.length === 3) {
      throw missingBlock();
    }
    return { request };
  });

  await performAction('fundBond', base, session, progress, targetTick);

  expect(mock.readContract.mock.calls.map(([request]) => request.blockNumber)).toEqual([undefined, 101n, 101n]);
  expect(mock.simulateContract.mock.calls.map(([request]) => [request.functionName, request.blockNumber]))
    .toEqual([['mint', undefined], ['approve', 101n], ['fundBond', 102n], ['fundBond', 102n]]);
  expect(mock.writeContract.mock.calls.map(([request]) => request.functionName)).toEqual(['mint', 'approve', 'fundBond']);
});

it('keeps checking the same submitted approval when its receipt is temporarily unavailable', async () => {
  const approvalHash = '0x' + 'cd'.repeat(32);
  mock.readContract.mockResolvedValueOnce(100_000_000n).mockResolvedValueOnce(0n);
  mock.writeContract.mockResolvedValueOnce(approvalHash);
  mock.receipt.mockRejectedValueOnce(missingBlock()).mockResolvedValueOnce({ status: 'success', blockNumber: 101n });

  await performAction('fundBond', base, session, progress, targetTick);

  expect(mock.receipt.mock.calls.map(([request]) => request.hash)).toEqual([approvalHash, approvalHash, hash]);
  expect(mock.writeContract.mock.calls.map(([request]) => request.functionName)).toEqual(['approve', 'fundBond']);
  expect(mock.simulateContract.mock.lastCall[0].blockNumber).toBe(101n);
});

it('retries an unavailable Sepolia state before asking the wallet to sign', async () => {
  mock.readContract.mockResolvedValue(100_000_000n).mockRejectedValueOnce(missingBlock());
  mock.simulateContract.mockRejectedValueOnce(missingBlock());

  await performAction('fundBond', base, session, progress, targetTick);

  expect(mock.readContract).toHaveBeenCalledTimes(3);
  expect(mock.simulateContract).toHaveBeenCalledTimes(2);
  expect(mock.writeContract.mock.calls.map(([request]) => request.functionName)).toEqual(['fundBond']);
});

it('explains a wallet RPC error without automatically resending a transaction', async () => {
  mock.readContract.mockResolvedValue(100_000_000n);
  mock.writeContract.mockRejectedValueOnce(missingBlock()).mockRejectedValueOnce(Error('Declined'));

  await expect(performAction('fundBond', base, session, progress, targetTick)).rejects.toThrow('Check your wallet activity');
  expect(mock.writeContract).toHaveBeenCalledTimes(1);
  expect(mock.receipt).not.toHaveBeenCalled();
  await expect(performAction('fundBond', base, session, progress, targetTick)).rejects.toThrow('Declined');
  expect(mock.writeContract).toHaveBeenCalledTimes(2);
});

it('stops on a contract rejection without retrying the confirmed block', async () => {
  mock.readContract.mockResolvedValueOnce(100_000_000n).mockResolvedValueOnce(0n);
  const revert = new BaseError('TRANSFER_FROM_FAILED');
  mock.simulateContract.mockImplementationOnce(async request => ({ request })).mockRejectedValueOnce(revert);

  await expect(performAction('fundBond', base, session, progress, targetTick)).rejects.toBe(revert);
  expect(mock.simulateContract).toHaveBeenCalledTimes(2);
  expect(mock.writeContract.mock.calls.map(([request]) => request.functionName)).toEqual(['approve']);
});

it('explains an indexing delay that outlasts the retry and preserves the confirmed mint', async () => {
  vi.useFakeTimers();
  try {
    mock.readContract.mockResolvedValueOnce(0n).mockRejectedValue(missingBlock());
    const action = performAction('fundBond', base, session, progress, targetTick);
    await Promise.all([
      expect(action).rejects.toThrow('still indexing the last confirmed transaction'),
      vi.runAllTimersAsync()
    ]);
    expect(mock.readContract).toHaveBeenCalledTimes(7);
    expect(mock.writeContract.mock.calls.map(([request]) => request.functionName)).toEqual(['mint']);
  } finally {
    vi.useRealTimers();
  }
});

it('encodes a single rerange and each terminal action', async () => {
  await performAction('start', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args).toEqual([-300,300,10n]);
  for (const action of ['settle','claim','cancel','expire']) {
    await performAction(action, base, session, progress, targetTick);
    expect(mock.simulateContract.mock.lastCall[0].functionName).toBe(action);
  }
  mock.receipt.mockResolvedValue({status:'reverted'});
  await expect(performAction('settle',base,session,progress,targetTick)).rejects.toThrow('reverted on chain');
});

it('uses price limits and the correct token for trades in either direction', async () => {
  await performAction('tradeUp', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args.slice(1)).toEqual([true,200_000n*10n**6n,123n]);
  expect(mock.readContract).toHaveBeenCalledWith(expect.objectContaining({functionName:'sqrtAtTick',args:[-60]}));
  await performAction('tradeDown', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args.slice(1)).toEqual([false,100n*10n**18n,123n]);
  expect(mock.readContract).toHaveBeenCalledWith(expect.objectContaining({functionName:'sqrtAtTick',args:[60]}));
  const otherOrder = { ...base, wethIs0: true, pool: [CONFIG.weth, CONFIG.usdc, 3000, 60, hook] };
  await performAction('tradeUp', otherOrder, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args.slice(1)).toEqual([false,200_000n*10n**6n,123n]);
  await performAction('tradeDown', otherOrder, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args.slice(1)).toEqual([true,100n*10n**18n,123n]);
  mock.readContract.mockResolvedValueOnce([1n,540]);
  await expect(performAction('tradeDown',base,session,progress,targetTick)).rejects.toThrow('price limit');
  mock.readContract.mockResolvedValueOnce([1n,-540]);
  await expect(performAction('tradeUp',base,session,progress,targetTick)).rejects.toThrow('price limit');
});

it('refreshes the separate Uniswap reference market in either direction', async () => {
  await performAction('refreshQuote', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args).toEqual([true,200_000n*10n**6n,123n]);
  mock.readContract.mockResolvedValueOnce([1n,200220]);
  await performAction('refreshQuote', base, session, progress, targetTick);
  expect(mock.simulateContract.mock.lastCall[0].args).toEqual([false,100n*10n**18n,123n]);
});
