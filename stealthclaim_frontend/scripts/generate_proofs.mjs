import { hash, num } from "starknet";

class SimpleMerkleTree {
    constructor(leaves) {
        this.leaves = leaves;
        this.tree = [leaves];
        let currentLevel = leaves;
        while (currentLevel.length > 1) {
            const nextLevel = [];
            for (let i = 0; i < currentLevel.length; i += 2) {
                if (i + 1 < currentLevel.length) {
                    const a = num.toBigInt(currentLevel[i]);
                    const b = num.toBigInt(currentLevel[i + 1]);
                    // Sort nodes before hashing (Standard Starknet OpenZeppelin method)
                    const [first, second] = a < b ? [a, b] : [b, a];
                    nextLevel.push(num.toHex(hash.computePoseidonHash(num.toHex(first), num.toHex(second))));
                } else {
                    nextLevel.push(currentLevel[i]);
                }
            }
            this.tree.push(nextLevel);
            currentLevel = nextLevel;
        }
    }

    getProof(index) {
        const proof = [];
        let currentIndex = index;
        for (let i = 0; i < this.tree.length - 1; i++) {
            const level = this.tree[i];
            const isRightNode = currentIndex % 2 !== 0;
            const siblingIndex = isRightNode ? currentIndex - 1 : currentIndex + 1;
            if (siblingIndex < level.length) {
                proof.push(level[siblingIndex]);
            }
            currentIndex = Math.floor(currentIndex / 2);
        }
        return proof;
    }
}

const eligibleAddresses = [
    '0x0276D3BE04CC634CC61FF9C5FA9044EE7F9AFB53835BDB86A9E19BDBD4BABA10',
    '0x054A62DEE7D7337DB27A9B6DB8BE7B4742AA3DB520FC77EED731DC609EE3DA51',
    '0x0318D80F3BBFB55CB6BA08E6EEFB0C226BFBAAFA4CACAD8013AF2C318EC1EBEF',
    '0x01138BF2A3C1EFAFEE27FDE397EEED9CC8EACE8BF6EBB25B4BE355CB839AC141'
];
const claimAmount = 100n * 10n ** 18n;
const POSEIDON_CONST = '0x2';

// 1. Generate local leaf Hashes identical to the Cairo contract
const leaves = eligibleAddresses.map(addr => {
    let state = hash.computePoseidonHash(addr, num.toHex(claimAmount));
    state = hash.computePoseidonHash(state, POSEIDON_CONST);
    return num.toHex(state);
});

// 2. Build the Tree
const tree = new SimpleMerkleTree(leaves);

// 3. Output the exact valid JSON map
const output = {};
eligibleAddresses.forEach((addr, i) => {
    output[addr] = { index: i, proof: tree.getProof(i) };
});

import fs from 'fs';
fs.writeFileSync('generated_proofs.json', JSON.stringify(output, null, 2));
console.log("Successfully generated JSON to generated_proofs.json");
