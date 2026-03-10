import { useEffect, useState } from "react";
import { Comment } from "../api/comments/route";

interface DiscussionThreadProps {
    airdropId: string;
    currentUserAddress?: string;
    onConnectWallet: () => void;
}

export default function DiscussionThread({ airdropId, currentUserAddress, onConnectWallet }: DiscussionThreadProps) {
    const [comments, setComments] = useState<Comment[]>([]);
    const [newCommentText, setNewCommentText] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    // Fetch comments on mount & when airdrop changes
    useEffect(() => {
        const fetchComments = async () => {
            try {
                const res = await fetch(`/api/comments?airdropId=${airdropId}`);
                if (res.ok) {
                    const data = await res.json();
                    setComments(data);
                }
            } catch (error) {
                console.error("Failed to fetch comments", error);
            }
        };

        if (airdropId) {
            fetchComments();
        }
    }, [airdropId]);

    const handleSubmitComment = async () => {
        if (!currentUserAddress) {
            onConnectWallet();
            return;
        }

        if (!newCommentText.trim()) return;

        setIsLoading(true);
        try {
            const res = await fetch("/api/comments", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    airdropId,
                    walletAddress: currentUserAddress,
                    text: newCommentText.trim(),
                }),
            });

            if (res.ok) {
                const { comment } = await res.json();
                setComments(prev => [...prev, comment]);
                setNewCommentText("");
            }
        } catch (error) {
            console.error("Submission failed", error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleUpvote = async (commentId: string) => {
        if (!currentUserAddress) {
            onConnectWallet();
            return;
        }

        try {
            const res = await fetch("/api/upvote", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ commentId, walletAddress: currentUserAddress }),
            });

            if (res.ok) {
                const { newUpvotes } = await res.json();
                setComments(prev =>
                    prev.map(c => c.commentId === commentId ? { ...c, upvotes: newUpvotes } : c)
                );
            } else if (res.status === 403) {
                // Already upvoted visual feedback could go here
                console.log("Already upvoted");
            }
        } catch (error) {
            console.error("Upvote failed", error);
        }
    };

    // Format Starknet address for display
    const formatAddress = (addr: string) => {
        if (!addr) return "";
        return `${addr.substring(0, 6)}...${addr.substring(addr.length - 4)}`;
    };

    return (
        <div className="w-full mt-8 pt-8 border-t border-white/10">
            <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                Forum Discussion
                <span className="bg-purple-500/20 text-purple-400 text-xs px-2 py-1 rounded-full">
                    {comments.length}
                </span>
            </h3>

            {/* Input Area */}
            <div className="mb-8">
                {currentUserAddress ? (
                    <div className="flex flex-col items-end gap-3">
                        <textarea
                            value={newCommentText}
                            onChange={(e) => setNewCommentText(e.target.value)}
                            placeholder="Share your thoughts or alpha about this airdrop..."
                            className="w-full h-24 px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:ring-2 focus:ring-purple-500/50 transition-all text-sm resize-none"
                            disabled={isLoading}
                        />
                        <button
                            onClick={handleSubmitComment}
                            disabled={isLoading || !newCommentText.trim()}
                            className="px-6 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:hover:bg-purple-600 text-white font-medium rounded-lg transition-colors"
                        >
                            {isLoading ? "Posting..." : "Post Comment"}
                        </button>
                    </div>
                ) : (
                    <div className="w-full p-6 border border-dashed border-white/20 rounded-xl flex flex-col items-center justify-center bg-white/5">
                        <p className="text-gray-400 mb-3 text-sm">Join the discussion to get the latest alpha.</p>
                        <button
                            onClick={onConnectWallet}
                            className="px-6 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors font-medium border border-white/10"
                        >
                            Connect Wallet to Post
                        </button>
                    </div>
                )}
            </div>

            {/* Comments List */}
            <div className="space-y-4">
                {comments.length === 0 ? (
                    <p className="text-center text-gray-500 py-8 italic">No comments yet. Be the first to start the discussion!</p>
                ) : (
                    comments.map(comment => (
                        <div key={comment.commentId} className="p-4 bg-white/5 border border-white/10 rounded-xl hover:border-white/20 transition-colors">
                            <div className="flex justify-between items-center mb-2">
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                                        <span className="text-xs font-bold text-white/80">
                                            {formatAddress(comment.walletAddress).substring(2, 4).toUpperCase()}
                                        </span>
                                    </div>
                                    <span className="font-mono text-sm text-gray-300 font-medium">
                                        {formatAddress(comment.walletAddress)}
                                    </span>
                                </div>
                                <span className="text-xs text-gray-500">
                                    {new Date(comment.timestamp).toLocaleDateString()}
                                </span>
                            </div>

                            <p className="text-sm text-gray-200 ml-10 mb-3">{comment.text}</p>

                            <div className="flex justify-start ml-10">
                                <button
                                    onClick={() => handleUpvote(comment.commentId)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-purple-500/20 text-gray-400 hover:text-purple-400 rounded-lg text-xs transition-colors group"
                                >
                                    <svg className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                                    </svg>
                                    {comment.upvotes}
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
