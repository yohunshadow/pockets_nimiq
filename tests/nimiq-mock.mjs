// Test double for the two providers Nimiq Pay injects (Nimiq + EIP-1193). Test-only, never shipped.
export const OWN = 'NQ18 U9LH 1SEH 7NRX 6G2V A6F2 B4B4 T55M XQ1N'
export const SHOP = 'NQ51 KX7C YXMA 54DS FDP3 FM3A LCV5 GRFK HT0R'
export const EVM_OWN = '0x1111111111111111111111111111111111111111'
export const EVM_SHOP = '0x2222222222222222222222222222222222222222'

export const mock = ({ OWN, EVM_OWN }) => {
  // Test double for the providers Nimiq Pay injects. Used only by this e2e harness, never shipped.
  window.__mock = { nimMode: 'ok', evmMode: 'ok', nimLuna: 500000000, usdt: 250_000_000, chain: '0x89', calls: [] }
  const M = window.__mock
  const err = (type, code, message) => Object.assign(new Error(message), { type, code, message, name: 'NimiqProviderError' })
  window.nimiqPay = { language: 'en', network: 'testnet' }
  const tx = async (p) => {
    M.calls.push(p)
    await new Promise((r) => setTimeout(r, 400))
    if (M.nimMode === 'cancel') throw err('PERMISSION_DENIED', 4001, 'User denied')
    if (M.nimMode === 'fail') throw err('INVALID_TRANSACTION', -32602, 'Insufficient balance')
    M.nimLuna -= p.value
    return 'ab'.repeat(32)
  }
  window.nimiq = {
    listAccounts: async () => [OWN],
    getBalance: async () => M.nimLuna,
    isConsensusEstablished: async () => true,
    getBlockNumber: async () => 3456789,
    sendBasicTransaction: tx,
    sendBasicTransactionWithData: tx,
    on() { return this },
  }
  window.ethereum = {
    request: async ({ method, params }) => {
      M.calls.push({ method, params })
      switch (method) {
        case 'eth_requestAccounts': return [EVM_OWN]
        case 'eth_chainId': return M.chain
        case 'wallet_switchEthereumChain': M.chain = params[0].chainId; return null
        case 'eth_call': return '0x' + M.usdt.toString(16).padStart(64, '0')
        case 'eth_getBalance': return '0x' + (10n ** 18n).toString(16)
        case 'eth_sendTransaction':
          await new Promise((r) => setTimeout(r, 400))
          if (M.evmMode === 'cancel') throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
          return '0x' + 'cd'.repeat(32)
        case 'eth_getTransactionReceipt': return { status: '0x1' }
        default: throw new Error('unsupported ' + method)
      }
    },
  }
}

