import fs from 'fs';
import { Account, json, RpcProvider } from 'starknet';

const rpcUrl = process.env.STARKNET_RPC_URL ?? 'https://starknet-sepolia-rpc.publicnode.com';
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
const accountAddress = process.env.DEPLOYER_ACCOUNT_ADDRESS;

if (!privateKey || !accountAddress) {
    console.error('Missing DEPLOYER_ACCOUNT_ADDRESS or DEPLOYER_PRIVATE_KEY.');
    process.exit(1);
}

// Initialize the RPC provider
const provider = new RpcProvider({ nodeUrl: rpcUrl });

// Initialize the Account with the OpenZeppelin payload parameters
const account = new Account({
    provider,
    address: accountAddress,
    signer: privateKey,
    cairoVersion: "1"
});

async function deployContracts() {
    try {
        console.log("=====================================");
        console.log("  Deploying StealthClaim via starknet.js  ");
        console.log("=====================================\n");
        console.log(`👤 Using Dev Account: ${account.address}`);

        console.log("\n🚀 1. Binding to Official Starknet Sepolia STRK Token...");
        const strkAddress = "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";
        console.log(`✅ STRK Address: ${strkAddress}`);

        console.log("\n🚀 2. Declaring and Deploying StealthClaim Factory...");
        const scCompiledSierra = json.parse(fs.readFileSync('../stealthclaim_contracts/target/dev/stealthclaim_contracts_StealthClaim.contract_class.json').toString("ascii"));
        const scCompiledCasm = json.parse(fs.readFileSync('../stealthclaim_contracts/target/dev/stealthclaim_contracts_StealthClaim.compiled_contract_class.json').toString("ascii"));

        const scDeployResponse = await account.declareAndDeploy({
            contract: scCompiledSierra,
            casm: scCompiledCasm,
            constructorCalldata: [strkAddress]
        }, {
            resourceBounds: {
                l2_gas: { max_amount: 200000000n, max_price_per_unit: 10000000000n }, // ~0.14 ETH limit at 10 GWei
                l1_gas: { max_amount: 5000n, max_price_per_unit: 100000000000000n }, // 0.0005 ETH limit
                l1_data_gas: { max_amount: 1000n, max_price_per_unit: 100000000000000n } // 0.0001 ETH limit
            }
        });

        console.log("⏳ Waiting for StealthClaim deployment transaction...");
        await provider.waitForTransaction(scDeployResponse.deploy.transaction_hash);
        console.log(`✅ StealthClaim Transaction Accepted`);

        console.log(`✅ StealthClaim Class Hash: ${scDeployResponse.declare.class_hash}`);
        console.log(`✅ StealthClaim Contract Address: ${scDeployResponse.deploy.contract_address}`);

        console.log("\n=====================================");
        console.log("🎉 STRK-ENABLED FACTORY DEPLOYMENT COMPLETE 🎉");
        console.log("Auto-writing addresses to .env.local file...");
        fs.writeFileSync('.env.local', `NEXT_PUBLIC_CONTRACT_ADDRESS="${scDeployResponse.deploy.contract_address}"\nNEXT_PUBLIC_TOKEN_ADDRESS="${strkAddress}"\n`);
        console.log(`✅ Frontend .env.local Successfully Updated!`);
        console.log("=====================================");

    } catch (error) {
        console.error("❌ Deployment failed:", error);
    }
}

deployContracts();
