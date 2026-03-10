import { hash, num } from "starknet";

const caller = "0x0276D3BE04CC634CC61FF9C5FA9044EE7F9AFB53835BDB86A9E19BDBD4BABA10";
const amountLow = "100000000000000000000";

let tsLeaf = num.toBigInt(hash.computePoseidonHash(caller, amountLow));

console.log("TS Leaf Hash: ", tsLeaf.toString());
console.log("TS Leaf Hash (Hex): ", num.toHex(tsLeaf));
