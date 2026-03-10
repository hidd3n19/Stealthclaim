#[cfg(test)]
mod tests {
    use core::poseidon::poseidon_hash_span;

    #[test]
    fn test_leaf_hash() {
        let caller: felt252 = 0x0276D3BE04CC634CC61FF9C5FA9044EE7F9AFB53835BDB86A9E19BDBD4BABA10;
        let amount: felt252 = 100000000000000000000;
        
        // Let's test standard sequence hashing which Starknet.js `computePoseidonHash` uses
        // It's essentially hashing (a, b) -> hash(hash(a, b, 2), 1) etc.
        // Let's just use the `poseidon_hash_span` which handles the layout
        let mut data = array![caller, amount];
        let cairo_leaf = poseidon_hash_span(data.span());
        
        println!("Cairo Leaf Hash: {:?}", cairo_leaf);
        
        // Hashing with explicit core::hash::HashStateTrait
        use core::hash::{HashStateTrait, HashStateExTrait};
        use core::poseidon::PoseidonTrait;
        
        let state = PoseidonTrait::new();
        let state = state.update(caller);
        let state = state.update(amount);
        let hash_direct = state.finalize();
        println!("Cairo Direct Hash State: {:?}", hash_direct);
    }
}
