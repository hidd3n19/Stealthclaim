import fs from 'fs';
import { NextResponse } from 'next/server';
import path from 'path';
import { Comment } from '../comments/route';

const COMMENTS_FILE = path.join(process.cwd(), 'data', 'comments.json');
const INTERACTION_FILE = path.join(process.cwd(), 'data', 'interactions.json');

// Interface to track wallet actions
interface WalletInteraction {
    walletAddress: string;
    likedCommentIds: string[];
}

export async function POST(request: Request) {
    try {
        const { commentId, walletAddress } = await request.json();

        if (!commentId || !walletAddress) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        // 1. Throttling/State Check: Has this wallet liked this comment?
        let interactions: WalletInteraction[] = [];
        if (fs.existsSync(INTERACTION_FILE)) {
            interactions = JSON.parse(fs.readFileSync(INTERACTION_FILE, 'utf-8'));
        }

        let userInteraction = interactions.find(i => i.walletAddress === walletAddress);
        if (!userInteraction) {
            userInteraction = { walletAddress, likedCommentIds: [] };
            interactions.push(userInteraction);
        }

        if (userInteraction.likedCommentIds.includes(commentId)) {
            return NextResponse.json({ error: "Already upvoted" }, { status: 403 });
        }

        // 2. Perform the Action
        userInteraction.likedCommentIds.push(commentId);
        fs.writeFileSync(INTERACTION_FILE, JSON.stringify(interactions, null, 2));

        // 3. Mutate the Comments JSON Database
        let comments: Comment[] = [];
        if (fs.existsSync(COMMENTS_FILE)) {
            comments = JSON.parse(fs.readFileSync(COMMENTS_FILE, 'utf-8'));
        }

        const commentIndex = comments.findIndex(c => c.commentId === commentId);
        if (commentIndex === -1) {
            return NextResponse.json({ error: "Comment not found" }, { status: 404 });
        }

        comments[commentIndex].upvotes += 1;
        fs.writeFileSync(COMMENTS_FILE, JSON.stringify(comments, null, 2));

        // Return updated upvote count
        return NextResponse.json({ success: true, newUpvotes: comments[commentIndex].upvotes });

    } catch (error) {
        console.error("Error upvoting:", error);
        return NextResponse.json({ error: "Failed to upvote" }, { status: 500 });
    }
}
