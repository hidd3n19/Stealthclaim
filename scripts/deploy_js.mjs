import fs from 'fs';
import { Account, json, RpcProvider } from 'starknet';

// Initialize the RPC provider
const provider = new RpcProvider({ nodeUrl: 'https://starknet-sepolia.public.blastapi.io/rpc/v0_7_1' });

// Initialize the account (Argent X)
const privateKey = process.env.ACCOUNT_PRIVATE_KEY;
const accountAddress = process.env.ACCOUNT_ADDRESS;

if (!privateKey || !accountAddress) {
    console.error("❌ Please export ACCOUNT_ADDRESS and ACCOUNT_PRIVATE_KEY environment variables.");
    process.exit(1);
}

const account = new Account(provider, accountAddress, privateKey);

async function deployContracts() {
    try {
        console.log("=====================================");
        console.log("  Deploying StealthClaim via starknet.js  ");
        console.log("=====================================\n");
        console.log(`👤 Using Account: ${account.address}`);

        // Read compiled contract artifacts (MockERC20)
        console.log("\n🚀 1. Declaring MockERC20...");
        const mockCompiledSierra = json.parse(fs.readFileSync('../stealthclaim_contracts/target/dev/stealthclaim_contracts_MockERC20.contract_class.json').toString("ascii"));
        const mockCompiledCasm = null; // json.parse(fs.readFileSync('../stealthclaim_contracts/target/dev/stealthclaim_contracts_MockERC20.compiled_contract_class.json').toString("ascii")); -> Since Starknet Foundry 0.56, casm is optional for declare

        // We only need sierra for typical declaration on modern testnet assuming UDC handles it, but starknet.js needs both if not using specific tx versions.
        // Actually, let's just use the Universal Deployer Contract (UDC) which starknet.js uses by default when you call `deployContract`.
        // Wait, for starknet 0.13.0+, we declare with just sierra using v3 transactions, but we need compiled class hash if not casm.
        // Let's use `account.declareAndDeploy`.

        let mockClassHash = "0x0";
        let mockAddress = "0x0";

        try {
            const deployResponse = await account.declareAndDeploy({
                contract: mockCompiledSierra,
                // casm: mockCompiledCasm // if needed
            });

            console.log("⏳ Waiting for MockERC20 deployment transaction...");
            const mockReceipt = await provider.waitForTransaction(deployResponse.deploy.transaction_hash);
            console.log(`✅ MockERC20 Transaction Accepted: ${mockReceipt.execution_status}`);

            mockClassHash = deployResponse.declare.class_hash;
            mockAddress = deployResponse.deploy.contract_address;
            console.log(`✅ MockERC20 Class Hash: ${mockClassHash}`);
            console.log(`✅ MockERC20 Contract Address: ${mockAddress}`);
        } catch (e) {
            console.log("⚠️ Declare failed (perhaps already declared). Attempting to deploy directly if we know the class hash...");
            throw e; // for now, let's just throw to see the exact error
        }

        console.log("\n🚀 2. Declaring StealthClaim Factory...");
        const scCompiledSierra = json.parse(fs.readFileSync('../stealthclaim_contracts/target/dev/stealthclaim_contracts_StealthClaim.contract_class.json').toString("ascii"));

        const scDeployResponse = await account.declareAndDeploy({
            contract: scCompiledSierra,
            constructorCalldata: [mockAddress]
        });

        console.log("⏳ Waiting for StealthClaim deployment transaction...");
        const scReceipt = await provider.waitForTransaction(scDeployResponse.deploy.transaction_hash);
        console.log(`✅ StealthClaim Transaction Accepted: ${scReceipt.execution_status}`);

        console.log(`✅ StealthClaim Class Hash: ${scDeployResponse.declare.class_hash}`);
        console.log(`✅ StealthClaim Contract Address: ${scDeployResponse.deploy.contract_address}`);

        console.log("\n=====================================");
        console.log("🎉 DEPLOYMENT COMPLETE 🎉");
        console.log("Update your Frontend with these addresses:");
        console.log(`NEXT_PUBLIC_CONTRACT_ADDRESS=${scDeployResponse.deploy.contract_address}`);
        console.log(`NEXT_PUBLIC_TOKEN_ADDRESS=${mockAddress}`);
        console.log("=====================================");

    } catch (error) {
        console.error("❌ Deployment failed:", error);
    }
}

deployContracts();
