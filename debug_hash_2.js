import { hash, num } from "starknet";

const caller = "0x0276D3BE04CC634CC61FF9C5FA9044EE7F9AFB53835BDB86A9E19BDBD4BABA10";
const amount = 100n * 10n ** 18n;

console.log("TS raw dual compute: ", num.toHex(hash.computePoseidonHash(caller, num.toHex(amount))));
console.log("TS array hashMany:   ", num.toHex(hash.poseidonHashMany([caller, num.toHex(amount)])));
