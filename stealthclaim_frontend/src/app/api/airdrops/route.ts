import fs from 'fs';
import { NextResponse } from 'next/server';
import path from 'path';

export const revalidate = 0;
export const dynamic = 'force-dynamic';

// Using absolute path to prevent Next.js from resolving into .next/server/data during high concurrency edge deployments
const dataFilePath = path.join(process.cwd(), 'data', 'airdrops.json');

// GET all deployed Airdrops from the local JSON file
export async function GET(request: Request) {
    const { searchParams } = new URL(request.url); // Extract intercept params to bypass Next.js internal buffer
    try {
        if (!fs.existsSync(dataFilePath)) {
            return NextResponse.json([]);
        }

        const fileData = fs.readFileSync(dataFilePath, 'utf8');
        const airdrops = JSON.parse(fileData || '[]');
        return NextResponse.json(airdrops, {
            headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
                'Pragma': 'no-cache',
                'Expires': '0',
                'Surrogate-Control': 'no-store'
            }
        });
    } catch (error) {
        console.error("Failed to read airdrops database", error);
        return NextResponse.json({ error: "Failed to load airdrops" }, { status: 500 });
    }
}

// POST a newly created Airdrop to the JSON file
export async function POST(request: Request) {
    try {
        const newAirdrop = await request.json();

        // Validate basic payload structure
        if (!newAirdrop || !newAirdrop.id || !newAirdrop.root) {
            return NextResponse.json({ error: "Invalid Airdrop payload" }, { status: 400 });
        }

        // Read existing array
        let existingAirdrops: any[] = [];
        if (fs.existsSync(dataFilePath)) {
            const fileData = fs.readFileSync(dataFilePath, 'utf8');
            existingAirdrops = JSON.parse(fileData || '[]');
        }

        // Push the new Airdrop to the start of the array
        const updatedAirdrops = [newAirdrop, ...existingAirdrops];

        // Ensure the directory exists
        const dir = path.dirname(dataFilePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        // Write fully structured back to file natively (simulating a database insert)
        fs.writeFileSync(dataFilePath, JSON.stringify(updatedAirdrops, null, 2));

        return NextResponse.json({ success: true, airdrop: newAirdrop }, { status: 201 });
    } catch (error) {
        console.error("Failed to save new airdrop", error);
        return NextResponse.json({ error: "Failed to save airdrop" }, { status: 500 });
    }
}
