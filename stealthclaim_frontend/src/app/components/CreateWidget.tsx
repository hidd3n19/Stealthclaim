"use client";

import { useState } from "react";
import { hash, num } from "starknet";

import { Airdrop } from "../page";

export default function CreateWidget({
    connectedAddress,
    onConnect,
    connection,
    onCreated
}: {
    connectedAddress?: string;
    onConnect: () => void;
    connection: any;
    onCreated: (airdrop: Airdrop) => void;
}) {
    const [airdropName, setAirdropName] = useState("");
    const [addressesRaw, setAddressesRaw] = useState("");
    const [status, setStatus] = useState<"idle" | "generating" | "deploying" | "verifying" | "error">("idle");
    const [errorMessage, setErrorMessage] = useState("");
    const [description, setDescription] = useState("");
    const [thumbnailUrl, setThumbnailUrl] = useState("");

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setThumbnailUrl(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    // Reading from Local Deployment .env
    const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "";
    const TOKEN_ADDRESS = process.env.NEXT_PUBLIC_TOKEN_ADDRESS || "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";

    const [claimAmount, setClaimAmount] = useState("10"); // Default 10 Tokens per user
    const [distributionMode, setDistributionMode] = useState<"uniform" | "variable">("uniform");

    const handleCreate = async () => {
        if (!airdropName.trim() || !addressesRaw.trim()) {
            setErrorMessage("Please fill all fields.");
            setStatus("error");
            return;
        }

        const parsedAmount = distributionMode === "uniform" ? parseFloat(claimAmount) : 0;
        const claimAmountWei = (!isNaN(parsedAmount) && parsedAmount > 0)
            ? BigInt(Math.floor(parsedAmount * 10 ** 18))
            : 0n;

        setStatus("generating");
        setErrorMessage("");

        // Simulate processing time for UI UX
        await new Promise(resolve => setTimeout(resolve, 800));

        try {
            // 1. Parse and sanitize the text area input (Split by newline only to preserve commas)
            const addressList = addressesRaw
                .split(/[\n]+/)
                .map(a => a.trim().replaceAll('\r', ''))
                .filter(a => a.length > 0);

            if (addressList.length === 0) {
                throw new Error("No valid Starknet addresses found.");
            }

            console.log(`Building Merkle Tree for ${addressList.length} addresses...`);

            // 2. Compute Leaves
            let leaves: string[] = [];
            let totalRequiredTokens = 0n;

            for (let entry of addressList) {
                const parts = entry.split(',').map(p => p.trim());
                let normalized = parts[0];
                if (!normalized.startsWith("0x")) {
                    normalized = "0x" + normalized;
                }

                let specificAmountWei = claimAmountWei;
                if (parts.length > 1) {
                    const parsedSpecific = parseFloat(parts[1]);
                    if (!isNaN(parsedSpecific) && parsedSpecific > 0) {
                        specificAmountWei = BigInt(Math.floor(parsedSpecific * 10 ** 18));
                    }
                }

                if (specificAmountWei === 0n) {
                    throw new Error(`Global Amount is empty. Please specify an exact amount for address ${normalized} (e.g., address, 10).`);
                }

                totalRequiredTokens += specificAmountWei;

                // computePoseidonHash(address, amount)
                // @ts-ignore
                const leaf = num.toHex(hash.computePoseidonHashOnElements([normalized, num.toHex(specificAmountWei)]));
                leaves.push(leaf);
            }

            // Standardize array length to power of 2 for tree building (pad with 0)
            let currentLevel = leaves.slice();

            // BUG FIX: Prevent Infinite Loop if only 1 address is provided!
            if (currentLevel.length === 0) {
                currentLevel.push("0x0");
            } else if (currentLevel.length === 1) {
                currentLevel.push("0x0");
            }

            const fillLen = Math.pow(2, Math.ceil(Math.log2(currentLevel.length)));
            while (currentLevel.length < fillLen) {
                currentLevel.push("0x0");
            }

            // 3. Build Merkle Root mathematically
            let nextLevel: string[] = [];

            // BUG FIX: Ensure we only loop if length > 1, and add safety breakout
            let safetyCounter = 0;
            while (currentLevel.length > 1 && safetyCounter < 1000) {
                safetyCounter++;
                for (let i = 0; i < currentLevel.length; i += 2) {
                    const left = currentLevel[i];
                    const right = currentLevel[i + 1] || "0x0";

                    let computedHash;
                    // Starknet Poseidon convention: sort before hashing
                    if (BigInt(left) < BigInt(right)) {
                        // @ts-ignore
                        computedHash = num.toHex(hash.computePoseidonHashOnElements([left, right]));
                    } else {
                        // @ts-ignore
                        computedHash = num.toHex(hash.computePoseidonHashOnElements([right, left]));
                    }
                    nextLevel.push(computedHash);
                }
                currentLevel = nextLevel;
                nextLevel = [];
            }

            const finalRoot = currentLevel[0];
            console.log("Locally Generated Merkle Root:", finalRoot);

            // Trigger Wallet Transaction to Deploy to Cairo Contract
            setStatus("deploying");

            if (!connection || !connection.account) {
                throw new Error("Wallet not connected. Cannot broadcast contract creation.");
            }

            const { transaction_hash } = await connection.account.execute([
                {
                    contractAddress: TOKEN_ADDRESS,
                    entrypoint: "approve",
                    calldata: [
                        CONTRACT_ADDRESS, // Spender: StealthClaim Contract
                        totalRequiredTokens.toString(), // amount.low
                        "0" // amount.high
                    ]
                },
                {
                    contractAddress: CONTRACT_ADDRESS,
                    entrypoint: "create_airdrop",
                    calldata: [
                        finalRoot,
                        totalRequiredTokens.toString(), // total_amount.low
                        "0" // total_amount.high
                    ]
                }
            ]);

            console.log("Tx Hash:", transaction_hash);

            setStatus("verifying"); // Use verifying to show processing

            let contractAirdropId = "1"; // Fallback

            try {
                const { RpcProvider } = await import("starknet");
                const provider = new RpcProvider({ nodeUrl: "https://starknet-sepolia-rpc.publicnode.com/" });

                // Wait for network confirmation and scan logs
                await provider.waitForTransaction(transaction_hash);
                const receipt: any = await provider.getTransactionReceipt(transaction_hash);

                if (receipt.events && receipt.events.length > 0) {
                    // Check from end since AirdropCreated is the Final Event emitted
                    for (let i = receipt.events.length - 1; i >= 0; i--) {
                        let ev = receipt.events[i];
                        // If it came from the main factory
                        if (ev.from_address.toLowerCase() === CONTRACT_ADDRESS.toLowerCase()) {
                            // The first data element structurally mapped in Cairo is `airdrop_id`
                            contractAirdropId = parseInt(ev.data[0]).toString();
                            break;
                        }
                    }
                }
            } catch (e) { console.error("Event parsing fallback required:", e); }

            const newAirdrop: Airdrop = {
                id: contractAirdropId,
                name: airdropName,
                root: finalRoot,
                tx: transaction_hash,
                amount: claimAmountWei > 0n ? claimAmountWei.toString() : "Variable CSV",
                description,
                thumbnailUrl,
                addresses: addressList
            };

            // Debugging Serialization Layer
            try {
                JSON.stringify(newAirdrop);
            } catch (serializationError: any) {
                console.error("FATAL SERIALIZATION ERROR:", serializationError);
                throw new Error("Failed to serialize Airdrop JSON payload. BigInt collision suspected.");
            }

            // Persist the Airdrop globally to the Next.js Local JSON Database
            const res = await fetch(`/api/airdrops?t=${Date.now()}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newAirdrop)
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(`Failed to save database state: ${errData.error || res.statusText}`);
            }

            onCreated(newAirdrop);

            // Clean up state
            setStatus("idle");
            setAirdropName("");
            setDescription("");
            setThumbnailUrl("");
            setAddressesRaw("");

        } catch (e: any) {
            console.error(e);
            setStatus("error");
            setErrorMessage(e.message || "Failed to generate Merkle Tree or Broadcast.");
        }
    };

    if (status === "generating" || status === "deploying") {
        return (
            <div className="w-full max-w-xl p-[1px] rounded-3xl bg-gradient-to-b from-white/10 to-transparent">
                <div className="w-full bg-neutral-950/80 backdrop-blur-xl p-12 rounded-[23px] flex flex-col items-center justify-center min-h-[400px]">
                    <div className="relative w-24 h-24 mb-8">
                        <div className="absolute inset-0 rounded-full border-t-2 border-green-500 animate-spin"></div>
                        <div className="absolute inset-2 rounded-full border-r-2 border-teal-400 animate-spin-slow"></div>
                        <div className="absolute inset-4 rounded-full border-b-2 border-blue-400 animate-ping opacity-20"></div>
                        <div className="absolute inset-0 flex items-center justify-center">
                            <svg className="w-8 h-8 text-white opacity-80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                {status === "generating" ? (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                                ) : (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                                )}
                            </svg>
                        </div>
                    </div>
                    <h3 className="text-xl font-semibold mb-2 animate-pulse">
                        {status === "generating" ? "Building Merkle Tree..." : "Broadcasting Deployment..."}
                    </h3>
                    <p className="text-gray-400 text-sm text-center max-w-xs">
                        {status === "generating"
                            ? "Hashing addresses securely in your browser."
                            : "Please sign the transaction in your Starknet wallet."}
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-2xl p-[1px] rounded-3xl bg-gradient-to-b from-white/10 to-transparent transition-all duration-500 animate-in fade-in slide-in-from-bottom-4">
            <div className="w-full bg-neutral-950/80 backdrop-blur-xl p-8 md:p-10 rounded-[23px] flex flex-col items-center">

                <div className="w-20 h-20 mb-6 rounded-2xl bg-gradient-to-b from-green-500/10 to-transparent border border-green-500/20 flex items-center justify-center shadow-inner">
                    <svg className="w-10 h-10 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                </div>

                <h3 className="text-2xl font-semibold mb-2">Create Airdrop Campaign</h3>
                <p className="text-gray-400 text-center mb-8">
                    Compile a list of Starknet wallet addresses into a cryptographic Zero-Knowledge Merkle Root verified directly on-chain.
                </p>

                <div className="w-full space-y-5 mb-8 text-left">
                    <div className="w-full">
                        <label className="block text-sm font-medium text-gray-400 mb-2">Campaign Name</label>
                        <input
                            type="text"
                            value={airdropName}
                            onChange={(e) => setAirdropName(e.target.value)}
                            placeholder="e.g., OG Community Distribution"
                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all font-mono text-sm placeholder:text-gray-600"
                        />
                    </div>

                    <div className="w-full">
                        <label className="block text-sm font-medium text-gray-400 mb-2">Campaign Description</label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Explain the purpose of this airdrop..."
                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 transition-all text-sm placeholder:text-gray-600 h-24 resize-y"
                        />
                    </div>

                    <div className="w-full">
                        <label className="block text-sm font-medium text-gray-400 mb-2">Upload Thumbnail image (Auto-converted to Base64)</label>
                        <div className="relative w-full h-32 border-2 border-dashed border-white/20 rounded-xl flex items-center justify-center hover:bg-white/5 transition-colors cursor-pointer overflow-hidden group">
                            <input type="file" accept="image/*" onChange={handleImageUpload} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
                            {thumbnailUrl ? (
                                <img src={thumbnailUrl} alt="Preview" className="w-full h-full object-cover" />
                            ) : (
                                <div className="flex flex-col items-center">
                                    <svg className="w-8 h-8 text-gray-400 mb-2 group-hover:scale-110 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                                    <span className="text-gray-500 font-medium text-sm">Click to select file</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="w-full">
                        <label className="block text-sm font-medium text-gray-400 mb-3">Distribution Mode</label>
                        <div className="flex bg-black/40 p-1.5 rounded-xl border border-white/10 relative z-10">
                            <button
                                onClick={() => setDistributionMode("uniform")}
                                className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all ${distributionMode === "uniform" ? "bg-white/10 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"}`}
                            >
                                Uniform Amount
                            </button>
                            <button
                                onClick={() => setDistributionMode("variable")}
                                className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all ${distributionMode === "variable" ? "bg-white/10 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"}`}
                            >
                                Variable Amount (CSV)
                            </button>
                        </div>
                    </div>

                    {distributionMode === "uniform" && (
                        <div className="w-full animate-in fade-in slide-in-from-top-2">
                            <label className="block text-sm font-medium text-gray-400 mb-2">Amount per Eligible User (STRK)</label>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                value={claimAmount}
                                onChange={(e) => setClaimAmount(e.target.value)}
                                placeholder="e.g., 0.1"
                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all font-mono text-sm placeholder:text-gray-600"
                            />
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-2 ml-1 flex justify-between">
                            <span>Eligible Starknet Addresses</span>
                            {distributionMode === "uniform" ? (
                                <span className="text-xs text-teal-400/80 bg-teal-500/10 px-2 py-0.5 rounded-md border border-teal-500/20">1 address per line</span>
                            ) : (
                                <span className="text-xs text-purple-400/80 bg-purple-500/10 px-2 py-0.5 rounded-md border border-purple-500/20">Format: address, amount</span>
                            )}
                        </label>
                        <textarea
                            placeholder={distributionMode === "uniform" ? "0x0276D3BE04CC...\n0x054A62DEE7D7..." : "0x0276D3BE04CC... , 350\n0x054A62DEE7D7... , 15.5"}
                            value={addressesRaw}
                            onChange={(e) => setAddressesRaw(e.target.value)}
                            className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-4 text-white placeholder-gray-600 focus:outline-none focus:border-green-500 transition-colors font-mono text-sm h-40 resize-y"
                        />
                    </div>
                </div>

                {status === "error" && (
                    <div className="w-full text-red-400 text-sm mb-6 px-4 py-3 bg-red-950/30 rounded-xl border border-red-900/50 flex items-start gap-3">
                        <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        <p>{errorMessage}</p>
                    </div>
                )}

                <button
                    onClick={connectedAddress ? handleCreate : onConnect}
                    className="w-full py-4 rounded-xl bg-gradient-to-r from-green-500 to-teal-500 text-white font-bold hover:opacity-90 transition-all shadow-[0_0_20px_rgba(34,197,94,0.3)] hover:shadow-[0_0_30px_rgba(34,197,94,0.5)] active:scale-[0.98]"
                >
                    {connectedAddress ? "Generate Tree & Deploy ZK Airdrop" : "Connect Wallet to Deploy"}
                </button>
            </div>
        </div>
    );
}
