#[cfg(test)]
mod tests {
    use starknet::ContractAddress;
    use snforge_std::{declare, ContractClassTrait, DeclareResultTrait, start_cheat_caller_address, stop_cheat_caller_address};
    use stealthclaim_contracts::IStealthClaimDispatcher;
    use stealthclaim_contracts::IStealthClaimDispatcherTrait;

    fn deploy_stealthclaim(token_address: ContractAddress) -> ContractAddress {
        let contract = declare("StealthClaim").unwrap().contract_class();
        let mut constructor_calldata = array![];
        constructor_calldata.append(token_address.into());
        let (contract_address, _) = contract.deploy(@constructor_calldata).unwrap();
        contract_address
    }

    fn deploy_mock_erc20() -> ContractAddress {
        let contract = declare("MockERC20").unwrap().contract_class();
        let mut constructor_calldata = array![];
        let (contract_address, _) = contract.deploy(@constructor_calldata).unwrap();
        contract_address
    }

    #[test]
    fn test_valid_claim() {
        let cairo_caller: ContractAddress = 0x01.try_into().unwrap();
        let cairo_amount: u256 = 1000;
        
        let mut leaf_data = array![cairo_caller.into(), cairo_amount.low.into()];
        let cairo_leaf = core::poseidon::poseidon_hash_span(leaf_data.span());
        let cairo_sibling = 0x67890;
        
        let cairo_leaf_u256: u256 = cairo_leaf.into();
        let cairo_sibling_u256: u256 = cairo_sibling.into();
        
        let mut root_data = array![];
        if cairo_leaf_u256 < cairo_sibling_u256 {
            root_data.append(cairo_leaf);
            root_data.append(cairo_sibling);
        } else {
            root_data.append(cairo_sibling);
            root_data.append(cairo_leaf);
        }
        
        let root = core::poseidon::poseidon_hash_span(root_data.span());
        
        let mock_token = deploy_mock_erc20();
        let contract_address = deploy_stealthclaim(mock_token);
        let dispatcher = IStealthClaimDispatcher { contract_address };
        
        let proof = array![cairo_sibling];
        let nullifier = 0x999;
        
        // 0. Register the dynamic airdrop as the creator
        let airdrop_id = dispatcher.create_airdrop(root);

        // 1. Simulate the claim coming from the recipient address
        start_cheat_caller_address(contract_address, cairo_caller);
        
        // 2. Verifies Proof using mapping
        // 3. Transacts with MockERC20 which panics explicitly with 'Token transfer failed' to prove execution succeeded
        dispatcher.claim(airdrop_id, cairo_amount, proof, nullifier);
        stop_cheat_caller_address(contract_address);
    }
}
