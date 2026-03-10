#!/bin/bash

# Configuration
RPC_URL="https://starknet-sepolia.public.blastapi.io/rpc/v0_7_1"

echo "====================================="
echo "  Deploying StealthClaim to Sepolia  "
echo "====================================="

if [ -z "$ACCOUNT_ADDRESS" ] || [ -z "$ACCOUNT_PRIVATE_KEY" ]; then
    echo "❌ Error: ACCOUNT_ADDRESS and ACCOUNT_PRIVATE_KEY environment variables must be exported first."
    echo "Run:"
    echo "export ACCOUNT_ADDRESS=0x..."
    echo "export ACCOUNT_PRIVATE_KEY=0x..."
    exit 1
fi

# Define an ephemeral keystore name so we don't pollute the local system
ACCOUNT_NAME="stealthclaim_deployer"
ACCOUNTS_FILE="snfoundry_accounts.json"

echo "⚙️ Wiping any corrupted keystore caches..."
rm -f $ACCOUNTS_FILE
rm -f ~/.config/starknet-foundry/snfoundry.toml

echo "⚙️ Importing Argent X Key to sncast Keystore ($ACCOUNT_NAME)..."
# Using --network sepolia bypasses the URL spec_version bug, and --type ready correctly maps to modern Argent parameters and curves
sncast --accounts-file $ACCOUNTS_FILE account import --name $ACCOUNT_NAME --address $ACCOUNT_ADDRESS --private-key $ACCOUNT_PRIVATE_KEY --network sepolia --type argent --silent

if [ $? -ne 0 ]; then
     echo "❌ Failed to link Argent X account."
     exit 1
fi

echo "📦 Building smart contracts..."
cd ../stealthclaim_contracts
scarb build

# Base cast options using the bypassed keystore
GLOBAL_OPTS="--accounts-file ../scripts/$ACCOUNTS_FILE --account $ACCOUNT_NAME"
SUBCMD_OPTS="--network sepolia"

# 1. Deploy MockERC20 First
echo ""
echo "🚀 1. Declaring MockERC20..."
# Declare
MOCK_DECLARE_OUT=$(sncast $GLOBAL_OPTS declare $SUBCMD_OPTS --contract-name MockERC20)
echo "$MOCK_DECLARE_OUT"

# Extract Class Hash
MOCK_CLASS_HASH=$(echo "$MOCK_DECLARE_OUT" | grep "class_hash:" | awk '{print $2}')

if [ -z "$MOCK_CLASS_HASH" ]; then
    echo "❌ Failed to extract MockERC20 class hash."
    exit 1
fi

echo "🚀 1b. Deploying MockERC20 class hash $MOCK_CLASS_HASH..."
MOCK_DEPLOY_OUT=$(sncast $GLOBAL_OPTS deploy $SUBCMD_OPTS --class-hash $MOCK_CLASS_HASH)
echo "$MOCK_DEPLOY_OUT"

MOCK_ADDRESS=$(echo "$MOCK_DEPLOY_OUT" | grep "contract_address:" | awk '{print $2}')
echo "✅ MockERC20 Deployed to: $MOCK_ADDRESS"

# 2. Deploy StealthClaim
echo ""
echo "🚀 2. Declaring StealthClaim Factory..."
SC_DECLARE_OUT=$(sncast $GLOBAL_OPTS declare $SUBCMD_OPTS --contract-name StealthClaim)
echo "$SC_DECLARE_OUT"

SC_CLASS_HASH=$(echo "$SC_DECLARE_OUT" | grep "class_hash:" | awk '{print $2}')

if [ -z "$SC_CLASS_HASH" ]; then
    echo "❌ Failed to extract StealthClaim class hash."
    exit 1
fi

echo "🚀 2b. Deploying StealthClaim with Mock ERC20 $MOCK_ADDRESS ($SC_CLASS_HASH)..."
# Constructor takes just the token address now!
SC_DEPLOY_OUT=$(sncast $GLOBAL_OPTS deploy $SUBCMD_OPTS --class-hash $SC_CLASS_HASH --constructor-calldata $MOCK_ADDRESS)
echo "$SC_DEPLOY_OUT"

SC_ADDRESS=$(echo "$SC_DEPLOY_OUT" | grep "contract_address:" | awk '{print $2}')
echo "✅ StealthClaim Factory Deployed to: $SC_ADDRESS"

echo ""
echo "====================================="
echo "🎉 DEPLOYMENT COMPLETE 🎉"
echo "Update your Frontend with these addresses:"
echo "NEXT_PUBLIC_CONTRACT_ADDRESS=$SC_ADDRESS"
echo "NEXT_PUBLIC_TOKEN_ADDRESS=$MOCK_ADDRESS"
echo "====================================="
