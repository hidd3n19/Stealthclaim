"use client";
import Head from "next/head";
import { useEffect, useState } from "react";
import ClaimWidget from "./components/ClaimWidget";
import CreateWidget from "./components/CreateWidget";
import DiscussionThread from "./components/DiscussionThread";

export type Airdrop = {
  id: string;
  name: string;
  root: string;
  tx: string;
  amount: string; // Changed from bigint to string for JSON serialization
  description: string;
  thumbnailUrl: string;
  addresses: string[]; // List of eligible addresses to simulate proof generation in PoC
};

export default function Home() {
  const [address, setAddress] = useState("");
  const [connection, setConnection] = useState<any>(null);

  const [activeTab, setActiveTab] = useState<"list" | "create" | "claim">("list");
  const [airdrops, setAirdrops] = useState<Airdrop[]>([]);
  const [activeAirdrop, setActiveAirdrop] = useState<Airdrop | null>(null);

  const fetchAirdrops = () => {
    fetch(`/api/airdrops?t=${Date.now()}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          return res.json();
        } else {
          throw new Error("Received non-JSON response from API");
        }
      })
      .then(data => {
        if (Array.isArray(data)) {
          setAirdrops(data);
        }
      })
      .catch(err => {
        console.error("Failed to load airdrops", err);
        setAirdrops([]); // Ensure it falls back cleanly to empty
      });
  };

  // Load Airdrops from Next.js JSON Database
  useEffect(() => {
    fetchAirdrops();
  }, []);

  useEffect(() => {
    const checkConnection = async () => {
      try {
        const { connect } = await import("get-starknet");
        const starknet = await connect({ modalMode: "neverAsk" });
        if (starknet) {
          setConnection(starknet);
          const sn = starknet as any;
          if (sn.account && sn.account.address) {
            setAddress(sn.account.address);
          } else if (sn.selectedAddress) {
            setAddress(sn.selectedAddress);
          }
        }
      } catch (e) {
        console.error(e);
      }
    };
    checkConnection();
  }, []);

  const handleConnect = async () => {
    try {
      const { connect } = await import("get-starknet");
      const starknet = await connect();
      if (starknet) {
        setConnection(starknet);
        const sn = starknet as any;
        if (sn.account && sn.account.address) {
          setAddress(sn.account.address);
        } else if (sn.selectedAddress) {
          setAddress(sn.selectedAddress);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDisconnect = async () => {
    try {
      const { disconnect } = await import("get-starknet");
      await disconnect();
      setConnection(null);
      setAddress("");
    } catch (e) {
      console.error(e);
    }
  };

  const onAirdropCreated = (newAirdrop: Airdrop) => {
    fetchAirdrops(); // Force hard refresh from API bypassing cache
    setAirdrops([newAirdrop, ...airdrops]); // Optimistic ui update
    setActiveTab("list");
  };

  return (
    <div className="min-h-screen bg-black text-white font-[family-name:var(--font-geist-sans)] selection:bg-purple-900 selection:text-white">
      <Head>
        <title>StealthClaim | Privacy-Preserving Airdrops</title>
        <meta name="description" content="Claim your Starknet airdrops securely and anonymously using Zero-Knowledge proofs." />
      </Head>

      <div className="fixed top-[-10%] left-[-10%] w-[50vw] h-[50vw] bg-purple-900/20 blur-[120px] rounded-full mix-blend-screen pointer-events-none" />
      <div className="fixed top-[40%] right-[-10%] w-[40vw] h-[40vw] bg-indigo-900/20 blur-[120px] rounded-full mix-blend-screen pointer-events-none" />

      <nav className="relative z-10 w-full max-w-7xl mx-auto px-6 py-6 flex justify-between items-center border-b border-white/5 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
            <span className="font-bold text-xl tracking-tighter">SC</span>
          </div>
          <span className="font-bold text-xl tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-white/60">
            StealthClaim
          </span>
        </div>
        <button
          onClick={address ? handleDisconnect : handleConnect}
          className="px-6 py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 transition-all font-medium text-sm font-mono">
          {address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "Connect Wallet"}
        </button>
      </nav>

      <main className="relative z-10 max-w-7xl mx-auto px-6 pt-24 pb-16 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-sm font-medium mb-8">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
          </span>
          Powered by Starknet ZK-Rollups
        </div>

        <div className="flex bg-white/5 backdrop-blur-md p-1.5 rounded-2xl border border-white/10 mb-8 inline-flex">
          <button
            onClick={() => { setActiveTab("list"); setActiveAirdrop(null); }}
            className={`px-8 py-2.5 rounded-xl font-medium transition-all duration-300 text-sm tracking-wide ${(activeTab === "list" || activeTab === "claim") ? "bg-white text-black shadow-lg" : "text-gray-400 hover:text-white hover:bg-white/5"}`}>
            Live Airdrops
          </button>
          <button
            onClick={() => setActiveTab("create")}
            className={`px-8 py-2.5 rounded-xl font-medium transition-all duration-300 text-sm tracking-wide ${activeTab === "create" ? "bg-white text-black shadow-lg" : "text-gray-400 hover:text-white hover:bg-white/5"}`}>
            Create Airdrop
          </button>
        </div>

        {activeTab === "list" && (
          <div className="w-full max-w-3xl flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4 leading-tight">
              Discover Active <span className="bg-clip-text text-transparent bg-gradient-to-r from-purple-400 via-indigo-400 to-blue-400">Campaigns</span>
            </h1>
            <p className="text-gray-400 mb-10 text-lg">Click an airdrop to verify your eligibility and claim anonymously.</p>

            {airdrops.length === 0 ? (
              <div className="w-full py-16 border border-white/10 rounded-3xl bg-white/5 flex flex-col items-center justify-center">
                <div className="w-16 h-16 mb-4 rounded-full bg-white/5 flex items-center justify-center">
                  <svg className="w-8 h-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                </div>
                <h3 className="text-xl font-semibold text-gray-300">No Airdrops Found</h3>
                <p className="text-gray-500 mt-2 text-sm">Be the first to launch a privacy-preserving campaign!</p>
              </div>
            ) : (
              <div className="w-full grid gap-4">
                {airdrops.map((ad) => (
                  <div
                    key={ad.id}
                    onClick={() => { setActiveAirdrop(ad); setActiveTab("claim"); }}
                    className="w-full bg-neutral-900/50 hover:bg-neutral-800/80 border border-white/5 hover:border-purple-500/50 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between cursor-pointer transition-all duration-300 group"
                  >
                    <div className="flex items-center gap-4 mb-4 sm:mb-0">
                      {ad.thumbnailUrl ? (
                        <div className="w-12 h-12 rounded-xl border border-white/10 overflow-hidden shadow-lg shadow-purple-900/20 bg-black/50 flex-shrink-0">
                          <img src={ad.thumbnailUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-xl border border-white/10 bg-gradient-to-br from-purple-500/20 to-indigo-600/20 flex items-center justify-center flex-shrink-0">
                          <span className="font-bold text-white/50 text-xs">SC</span>
                        </div>
                      )}
                      <div className="flex flex-col text-left">
                        <h3 className="text-xl font-bold text-white mb-1 group-hover:text-purple-300 transition-colors">{ad.name}</h3>
                        <span className="text-sm font-mono text-gray-500">Root: {ad.root.slice(0, 10)}...{ad.root.slice(-8)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="px-4 py-1.5 bg-green-500/10 text-green-400 rounded-full text-sm font-medium border border-green-500/20">
                        {ad.addresses.length} Eligible
                      </div>
                      <svg className="w-6 h-6 text-gray-600 group-hover:translate-x-1 group-hover:text-white transition-all" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "claim" && activeAirdrop && (
          <div className="w-full flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500">
            <button onClick={() => setActiveTab("list")} className="mb-6 text-gray-400 hover:text-white text-sm flex items-center gap-2 transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              Back to Airdrops
            </button>
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4 leading-tight text-center">
              Claiming {activeAirdrop.name}
            </h1>
            <p className="text-gray-400 mb-10 text-lg text-center">Your identity is shielded by Zero-Knowledge cryptography.</p>

            <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-8">
              <div className="w-full max-w-xl">
                <ClaimWidget connectedAddress={address} onConnect={handleConnect} connection={connection} airdrop={activeAirdrop} />
              </div>

              <div className="w-full">
                <DiscussionThread
                  airdropId={activeAirdrop.id}
                  currentUserAddress={address}
                  onConnectWallet={handleConnect}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "create" && (
          <div className="w-full flex flex-col items-center">
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4 leading-tight">
              Deploy ZK <span className="bg-clip-text text-transparent bg-gradient-to-r from-purple-400 via-indigo-400 to-blue-400">Campaign</span>
            </h1>
            <p className="text-gray-400 mb-10 text-lg">Mathematically secure distribution in seconds.</p>
            <CreateWidget connectedAddress={address} onConnect={handleConnect} connection={connection} onCreated={onAirdropCreated} />
          </div>
        )}

      </main>

      <footer className="fixed bottom-0 w-full py-6 text-center text-sm text-gray-600">
        <p>Built for the Re{'{'}define{'}'} Hackathon</p>
      </footer>
    </div>
  );
}
