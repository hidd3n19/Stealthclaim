import { RpcProvider, CallData, ec } from 'starknet';

const provider = new RpcProvider({ nodeUrl: process.env.STARKNET_RPC_URL ?? 'https://api.cartridge.gg/x/starknet/sepolia' });
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
const accountAddress = process.env.DEPLOYER_ACCOUNT_ADDRESS;

if (!privateKey || !accountAddress) {
    throw new Error('Missing DEPLOYER_ACCOUNT_ADDRESS or DEPLOYER_PRIVATE_KEY.');
}

async function run() {
    const msgHash = '0x123';
    const sigRaw = ec.starkCurve.sign(msgHash, privateKey);
    const r = "0x" + sigRaw.r.toString(16);
    const s = "0x" + sigRaw.s.toString(16);
    
    // Test different variations
    const combinations = [
        [r, s],
        ["0x0", r, s],
        ["0x1", r, s],
        ["0x0", "0x0", r, s],
        ["0x0", "0x1", r, s],
        ["0x1", "0x0", r, s],
        ["0x1", "0x1", r, s],
        [r, s, "0x0"],
        [r, s, "0x1"]
    ];

    for (let c of combinations) {
        try {
            const calldata = CallData.compile({
                hash: msgHash,
                signature: c
            });
            const res = await provider.callContract({
                contractAddress: accountAddress,
                entrypoint: 'is_valid_signature',
                calldata
            });
            console.log(`Variation ${JSON.stringify(c)}: SUCCESS ->`, res.result);
        } catch (e) {
            // console.log(`Variation ${JSON.stringify(c)}: Failed length`);
        }
    }
}
run();
