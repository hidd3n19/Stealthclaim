import fs from 'fs';
import { NextResponse } from 'next/server';
import path from 'path';

// Define the absolute path to the comments.json file from the backend node process
const DATA_FILE = path.join(process.cwd(), 'data', 'comments.json');
const INTERACTION_FILE = path.join(process.cwd(), 'data', 'interactions.json');

// Interface mapping for the raw payload
export interface Comment {
    commentId: string;
    airdropId: string;
    walletAddress: string;
    text: string;
    timestamp: number;
    upvotes: number;
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const airdropId = searchParams.get('airdropId');

        if (!fs.existsSync(DATA_FILE)) {
            return NextResponse.json([]);
        }
        const fileContent = fs.readFileSync(DATA_FILE, 'utf-8');
        let comments: Comment[] = JSON.parse(fileContent);

        // Filter immediately if the UI is querying a distinct ID
        if (airdropId) {
            comments = comments.filter(c => c.airdropId === airdropId);
        }

        return NextResponse.json(comments);
    } catch (error) {
        console.error("Error reading comments:", error);
        return NextResponse.json({ error: "Failed to load comments" }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const newComment = await request.json();

        // 1. Verify required payload maps
        if (!newComment.airdropId || !newComment.walletAddress || !newComment.text) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        // 2. Synthesize internal parameters 
        const comment: Comment = {
            commentId: `c_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            airdropId: newComment.airdropId,
            walletAddress: newComment.walletAddress,
            text: newComment.text,
            timestamp: Date.now(),
            upvotes: 0
        };

        // 3. Inject into JSON
        let comments: Comment[] = [];
        if (fs.existsSync(DATA_FILE)) {
            const fileContent = fs.readFileSync(DATA_FILE, 'utf-8');
            comments = JSON.parse(fileContent);
        }

        comments.push(comment);
        fs.writeFileSync(DATA_FILE, JSON.stringify(comments, null, 2));

        return NextResponse.json({ success: true, comment });

    } catch (error) {
        console.error("Error saving comment:", error);
        return NextResponse.json({ error: "Failed to save comment" }, { status: 500 });
    }
}
