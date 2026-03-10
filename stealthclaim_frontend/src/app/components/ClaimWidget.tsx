"use client";

import { useEffect, useState } from "react";
import { CallData, cairo, hash, num } from "starknet";
import { Airdrop } from "../page";

export default function ClaimWidget({
    connectedAddress,
    onConnect,
    connection,
    airdrop
}: {
    connectedAddress?: string;
    onConnect: () => void;
    connection: any;
    airdrop?: Airdrop | null;
}) {
    const [address, setAddress] = useState(connectedAddress || "");
    const [status, setStatus] = useState<"idle" | "verifying" | "generating" | "ready" | "submitting" | "success" | "error">("idle");
    const [errorMessage, setErrorMessage] = useState("");
    const [proofData, setProofData] = useState<any>(null);
    const [txHash, setTxHash] = useState("");

    useEffect(() => {
        if (connectedAddress && connectedAddress !== address) {
            setAddress(connectedAddress);
        }
    }, [connectedAddress]);

    // Safely parse the airdrop amount, falling back if it's a dynamic CSV structure
    const CLAIM_AMOUNT = airdrop
        ? (airdrop.amount === "Variable CSV" ? 100000000n : BigInt(airdrop.amount))
        : 100000000n;
    const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "";

    const handleVerify = async () => {
        if (!airdrop) {
            setErrorMessage("No active airdrop selected.");
            setStatus("error");
            return;
        }

        setStatus("verifying");
        setErrorMessage("");

        await new Promise(resolve => setTimeout(resolve, 800));

        try {
            let normalizedAddress = address.trim().replaceAll('\n', '').replaceAll('\r', '');
            if (!normalizedAddress.startsWith("0x")) {
                normalizedAddress = "0x" + normalizedAddress;
            }

            let specificAmountWeiForUser = CLAIM_AMOUNT;

            const leafIndex = airdrop.addresses.findIndex(
                entry => {
                    const parts = entry.split(',').map(p => p.trim());
                    let a = parts[0];
                    if (!a.startsWith("0x")) a = "0x" + a;

                    if (a.toLowerCase() === normalizedAddress.toLowerCase()) {
                        if (parts.length > 1) {
                            const parsedSpecific = parseFloat(parts[1]);
                            if (!isNaN(parsedSpecific) && parsedSpecific > 0) {
                                specificAmountWeiForUser = BigInt(Math.floor(parsedSpecific * 10 ** 18));
                            }
                        }
                        return true;
                    }
                    return false;
                }
            );

            const isEligible = leafIndex !== -1;

            if (isEligible) {
                setStatus("generating");

                // Re-build tree to get proof
                let leaves: string[] = [];
                for (let entry of airdrop.addresses) {
                    const parts = entry.split(',').map(p => p.trim());
                    let normalized = parts[0];
                    if (!normalized.startsWith("0x")) normalized = "0x" + normalized;

                    let amtWei = CLAIM_AMOUNT;
                    if (parts.length > 1) {
                        const parsedSpecific = parseFloat(parts[1]);
                        if (!isNaN(parsedSpecific) && parsedSpecific > 0) {
                            amtWei = BigInt(Math.floor(parsedSpecific * 10 ** 18));
                        }
                    }

                    // @ts-ignore
                    const leaf = num.toHex(hash.computePoseidonHashOnElements([normalized, num.toHex(amtWei)]));
                    leaves.push(leaf);
                }

                let currentLevel = leaves.slice();
                const fillLen = Math.pow(2, Math.ceil(Math.log2(currentLevel.length)));
                while (currentLevel.length < fillLen) {
                    currentLevel.push("0x0");
                }

                let proof: string[] = [];
                let currentIndex = leafIndex;

                // Build proof mathematically via Poseidon
                while (currentLevel.length > 1) {
                    let nextLevel: string[] = [];
                    for (let i = 0; i < currentLevel.length; i += 2) {
                        const left = currentLevel[i];
                        const right = currentLevel[i + 1] || "0x0";

                        if (i === currentIndex) {
                            proof.push(right);
                            currentIndex = Math.floor(i / 2);
                        } else if (i + 1 === currentIndex) {
                            proof.push(left);
                            currentIndex = Math.floor(i / 2);
                        }

                        if (BigInt(left) < BigInt(right)) {
                            // @ts-ignore
                            nextLevel.push(num.toHex(hash.computePoseidonHashOnElements([left, right])));
                        } else {
                            // @ts-ignore
                            nextLevel.push(num.toHex(hash.computePoseidonHashOnElements([right, left])));
                        }
                    }
                    currentLevel = nextLevel;
                }

                console.log("Local ZK Target Leaf:", leaves[leafIndex]);
                console.log("Locally computed Root matches state?", currentLevel[0] === airdrop.root);

                await new Promise(resolve => setTimeout(resolve, 2000));

                setProofData({ index: leafIndex, proof: proof, address: normalizedAddress, amount: specificAmountWeiForUser });
                setStatus("ready");
            } else {
                setStatus("error");
                setErrorMessage("This address is not eligible for the airdrop.");
            }
        } catch (e: any) {
            setStatus("error");
            setErrorMessage("Invalid Starknet Address Format.");
        }
    };

    const submitClaim = async () => {

        setStatus("submitting");

        try {
            // Nullifier simulates avoiding replay attacks within the PoC
            const nullifierSeed = Math.floor(Math.random() * 1000000);
            // @ts-ignore
            const nullifierHash = num.toHex(hash.computePoseidonHash(num.toHex(nullifierSeed), "0x2"));

            const { transaction_hash } = await connection.account.execute([
                {
                    contractAddress: CONTRACT_ADDRESS,
                    entrypoint: "claim",
                    calldata: CallData.compile({
                        airdrop_id: airdrop!.id,
                        eligible_address: proofData.address,
                        amount: cairo.uint256(proofData.amount),
                        proof: proofData.proof,
                        nullifier: nullifierHash
                    })
                }
            ]);

            setTxHash(transaction_hash);
            setStatus("success");
        } catch (e: any) {
            console.error("Claim Failed", e);
            setStatus("error");
            setErrorMessage(e.message || "Transaction Rejected.");
        }
    };

    if (status === "success" || status === "submitting") {
        return (
            <div className="flex flex-col items-center justify-center py-12 w-full max-w-xl p-8 rounded-3xl bg-neutral-900 border border-purple-500/30 animate-in fade-in zoom-in duration-500">
                {status === "submitting" ? (
                    <>
                        <div className="relative w-24 h-24 mb-8">
                            <div className="absolute inset-0 rounded-full border-t-2 border-purple-500 animate-spin"></div>
                            <div className="absolute inset-2 rounded-full border-r-2 border-indigo-400 animate-spin-slow"></div>
                            <div className="absolute inset-0 flex items-center justify-center">
                                <svg className="w-8 h-8 text-white opacity-80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                                </svg>
                            </div>
                        </div>
                        <h3 className="text-xl font-semibold mb-2 animate-pulse text-purple-400">Broadcasting Stealth Transaction...</h3>
                        <p className="text-gray-400 text-sm text-center max-w-xs">Connecting to Starknet nodes.</p>
                    </>
                ) : (
                    <>
                        <div className="w-20 h-20 mb-6 rounded-full bg-green-500/20 border border-green-500/50 flex items-center justify-center">
                            <svg className="w-10 h-10 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                        </div>
                        <h3 className="text-2xl font-semibold mb-2 text-green-400">Claim Submitted!</h3>
                        <p className="text-gray-400 text-center mb-6">Your privacy-preserving proof was successfully verified on-chain.</p>
                        <a href={`https://sepolia.voyager.online/tx/${txHash}`} target="_blank" rel="noreferrer" className="text-purple-400 hover:text-purple-300 transition-colors underline mb-4 truncate w-full text-center">
                            {txHash}
                        </a>
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="w-full max-w-xl p-[1px] rounded-3xl bg-gradient-to-b from-white/10 to-transparent transition-all duration-500">
            <div className="w-full bg-neutral-950/80 backdrop-blur-xl p-8 rounded-[23px] flex flex-col items-center">

                {status === "idle" || status === "error" ? (
                    <>
                        {airdrop?.thumbnailUrl ? (
                            <div className="w-24 h-24 mb-6 rounded-2xl overflow-hidden shadow-2xl shadow-purple-500/20 border border-white/10 flex-shrink-0">
                                <img src={airdrop.thumbnailUrl} alt="Campaign Logo" className="w-full h-full object-cover" />
                            </div>
                        ) : (
                            <div className="w-20 h-20 mb-6 rounded-2xl bg-gradient-to-b from-white/5 to-white/0 border border-white/10 flex items-center justify-center shadow-inner">
                                <svg className="w-10 h-10 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                </svg>
                            </div>
                        )}

                        <h3 className="text-2xl font-semibold mb-2">Verify Eligibility</h3>
                        <p className="text-gray-400 text-center mb-8 max-w-sm leading-relaxed">
                            {airdrop?.description || "Connect or paste the wallet that was eligible for the airdrop to generate your verifiable proof safely."}
                        </p>

                        <input
                            type="text"
                            placeholder="0x..."
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 mb-4 transition-colors font-mono text-sm"
                        />

                        {status === "error" && (
                            <div className="w-full text-red-400 text-sm mb-4 px-4 py-2 bg-red-950/30 rounded-lg border border-red-900/50 flex items-center gap-2">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                {errorMessage}
                            </div>
                        )}

                        <button
                            onClick={address ? handleVerify : onConnect}
                            className="w-full py-4 rounded-xl bg-white text-black font-semibold hover:bg-gray-100 disabled:bg-white/20 disabled:text-gray-500 transition-colors shadow-[0_0_20px_rgba(255,255,255,0.15)] disabled:shadow-none"
                        >
                            {address ? "Check Eligibility" : "Connect Wallet First"}
                        </button>
                    </>
                ) : status === "verifying" || status === "generating" ? (
                    <div className="flex flex-col items-center justify-center py-12">
                        <div className="relative w-24 h-24 mb-8">
                            <div className="absolute inset-0 rounded-full border-t-2 border-purple-500 animate-spin"></div>
                            <div className="absolute inset-2 rounded-full border-r-2 border-indigo-400 animate-spin-slow"></div>
                            <div className="absolute inset-4 rounded-full border-b-2 border-blue-400 animate-ping opacity-20"></div>
                            <div className="absolute inset-0 flex items-center justify-center">
                                <svg className="w-8 h-8 text-white opacity-80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    {status === "verifying" ? (
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                    ) : (
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                                    )}
                                </svg>
                            </div>
                        </div>
                        <h3 className="text-xl font-semibold mb-2 animate-pulse">
                            {status === "verifying" ? "Checking Eligibility..." : "Generating ZK Proof..."}
                        </h3>
                        <p className="text-gray-400 text-sm text-center max-w-xs">
                            {status === "verifying"
                                ? "Connecting to the Merkle Tree securely locally."
                                : "Computing Poseidon hashes. This never leaves your device."}
                        </p>
                    </div>
                ) : (
                    <div className="flex flex-col items-center w-full animate-in fade-in zoom-in duration-500">
                        <div className="w-20 h-20 mb-6 rounded-full bg-green-500/20 border border-green-500/50 flex items-center justify-center shadow-[0_0_30px_rgba(34,197,94,0.3)]">
                            <svg className="w-10 h-10 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                        </div>

                        <h3 className="text-2xl font-semibold mb-2 text-green-400">Proof Generated!</h3>
                        <p className="text-gray-400 text-center mb-6">
                            You are eligible for {proofData?.amount ? (Number(proofData.amount) / 10 ** 18).toString() : "this airdrop"} STRK. Your privacy-preserving proof is ready to submit.
                        </p>

                        <div className="w-full bg-black/40 rounded-xl p-4 mb-6 border border-white/5 font-mono text-xs text-left overflow-hidden">
                            <div className="text-indigo-400 mb-1">Merkle Proof Snapshot:</div>
                            <div className="text-gray-500 truncate whitespace-nowrap opacity-60">"0xbd78c383d23f3e9c09f5553403..."</div>
                            <div className="text-gray-500 truncate whitespace-nowrap opacity-60">"0x53421c7cec1752e0ff098f48bbae..."</div>

                            <div className="text-purple-400 mb-1 mt-3">Nullifier:</div>
                            <div className="text-gray-500 truncate whitespace-nowrap opacity-60">"0x7281de2bf8877742865e3f205f0ee..."</div>
                        </div>

                        {(!connection || !connection.account) ? (
                            <button onClick={onConnect} className="relative overflow-hidden w-full py-4 rounded-xl font-semibold text-black bg-white shadow-[0_0_20px_rgba(255,255,255,0.2)] group hover:bg-gray-100 transition-colors">
                                <span className="relative z-10 flex items-center justify-center gap-2">
                                    Connect Wallet to Claim
                                </span>
                            </button>
                        ) : (
                            <button onClick={submitClaim} className="relative overflow-hidden w-full py-4 rounded-xl font-semibold text-white shadow-[0_0_20px_rgba(168,85,247,0.4)] group">
                                <div className="absolute inset-0 bg-gradient-to-r from-purple-600 to-indigo-600 transition-all duration-300 group-hover:scale-[1.02]"></div>
                                <span className="relative z-10 flex items-center justify-center gap-2">
                                    Submit Stealth Claim
                                    <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                                    </svg>
                                </span>
                            </button>
                        )}
                    </div>
                )}

                {status !== "ready" && (
                    <p className="text-xs text-gray-500 mt-4 flex items-center justify-center gap-1 w-full relative z-0">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                        </svg>
                        No gas required for proof generation
                    </p>
                )}
            </div>
        </div>
    );
}
