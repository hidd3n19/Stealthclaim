pub mod mock_erc20;

#[starknet::interface]
pub trait IStealthClaim<TContractState> {
    fn create_airdrop(ref self: TContractState, merkle_root: felt252, total_amount: u256) -> felt252;
    
    fn claim(
        ref self: TContractState, 
        airdrop_id: felt252,
        eligible_address: felt252,
        amount: u256, 
        proof: Array<felt252>, 
        nullifier: felt252
    );
    
    fn has_claimed(self: @TContractState, airdrop_id: felt252, nullifier: felt252) -> bool;
}

// Ensure the standard library provides the interface to transfer ERC20 tokens
#[starknet::interface]
pub trait IERC20<TContractState> {
    fn transfer(ref self: TContractState, recipient: starknet::ContractAddress, amount: u256) -> bool;
    fn transfer_from(ref self: TContractState, sender: starknet::ContractAddress, recipient: starknet::ContractAddress, amount: u256) -> bool;
}

#[starknet::contract]
pub mod StealthClaim {
    use starknet::{ContractAddress, get_caller_address, get_contract_address};
    use core::poseidon::poseidon_hash_span;
    use starknet::storage::{
        Map, StorageMapReadAccess, StorageMapWriteAccess, 
        StoragePointerReadAccess, StoragePointerWriteAccess
    };
    use super::{IERC20Dispatcher, IERC20DispatcherTrait};

    #[storage]
    struct Storage {
        airdrop_count: felt252,
        // airdrop_id -> merkle_root
        airdrops: Map<felt252, felt252>,
        token_address: ContractAddress,
        // (airdrop_id, nullifier) -> bool (has claimed)
        used_nullifiers: Map<(felt252, felt252), bool>,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        ClaimSuccessful: ClaimSuccessful,
        AirdropCreated: AirdropCreated,
    }

    #[derive(Drop, starknet::Event)]
    pub struct AirdropCreated {
        pub airdrop_id: felt252,
        pub creator: ContractAddress,
        pub merkle_root: felt252,
    }

    #[derive(Drop, starknet::Event)]
    pub struct ClaimSuccessful {
        pub nullifier: felt252,
        pub recipient: ContractAddress,
        pub amount: u256,
    }

    #[constructor]
    fn constructor(
        ref self: ContractState, 
        token_address: ContractAddress
    ) {
        self.airdrop_count.write(0);
        self.token_address.write(token_address);
    }

    #[abi(embed_v0)]
    impl StealthClaimImpl of super::IStealthClaim<ContractState> {
        
        /// Allows any user to create a new ZK Airdrop by registering a Merkle Root.
        /// Returns the unique `airdrop_id` generated for this distribution.
        fn create_airdrop(ref self: ContractState, merkle_root: felt252, total_amount: u256) -> felt252 {
            let caller = get_caller_address();
            let this_contract = get_contract_address();
            let new_id = self.airdrop_count.read() + 1;
            
            // Escrow the total required tokens into this contract securely
            let token_dispatcher = super::IERC20Dispatcher { contract_address: self.token_address.read() };
            let transfer_success = token_dispatcher.transfer_from(caller, this_contract, total_amount);
            assert(transfer_success, 'Create: Token transfer failed');
            
            self.airdrop_count.write(new_id);
            self.airdrops.write(new_id, merkle_root);
            
            self.emit(Event::AirdropCreated(AirdropCreated {
                airdrop_id: new_id,
                creator: caller,
                merkle_root: merkle_root
            }));
            
            new_id
        }

        /// Processes a claim using a zero-knowledge Merkle Proof and Nullifier.
        /// Ensure the caller is completely decoupled from the original eligible identity.
        fn claim(
            ref self: ContractState, 
            airdrop_id: felt252,
            eligible_address: felt252,
            amount: u256, 
            proof: Array<felt252>, 
            nullifier: felt252
        ) {
            let caller = get_caller_address();
            
            // 1. Verify the airdrop exists
            let root = self.airdrops.read(airdrop_id);
            assert(root != 0, 'Claim: Invalid Airdrop ID');

            // 2. Check if the nullifier has already been used for this specific airdrop
            assert(!self.used_nullifiers.read((airdrop_id, nullifier)), 'Claim: Nullifier already used');

            // 3. Verify the Merkle Proof
            let mut leaf_data = ArrayTrait::new();
            leaf_data.append(eligible_address);
            leaf_data.append(amount.low.into()); 
            
            let leaf = poseidon_hash_span(leaf_data.span());
            let is_valid = self.verify_proof(leaf, proof, root);
            assert(is_valid, 'Claim: Invalid Merkle Proof');

            // 4. Mark the nullifier as used (Checks-Effects-Interactions pattern)
            self.used_nullifiers.write((airdrop_id, nullifier), true);

            // 5. Transfer the tokens to the new, anonymous wallet
            let token_dispatcher = super::IERC20Dispatcher { contract_address: self.token_address.read() };
            let transfer_success = token_dispatcher.transfer(caller, amount);
            assert(transfer_success, 'Claim: Token transfer failed');

            // Emit an event that the claim was successful
            self.emit(Event::ClaimSuccessful(ClaimSuccessful { 
                nullifier: nullifier, 
                recipient: caller, 
                amount: amount 
            }));
        }

        fn has_claimed(self: @ContractState, airdrop_id: felt252, nullifier: felt252) -> bool {
            self.used_nullifiers.read((airdrop_id, nullifier))
        }
    }

    #[generate_trait]
    impl InternalFunctions of InternalFunctionsTrait {
        
        /// Recalculates the Merkle Root using the provided proof and leaf hash.
        /// Returns true if the calculated root matches the stored root.
        fn verify_proof(
            self: @ContractState, 
            leaf: felt252, 
            mut proof: Array<felt252>, 
            root: felt252
        ) -> bool {
            let mut current_hash = leaf;
            
            loop {
                match proof.pop_front() {
                    Option::Some(proof_element) => {
                        // Starknet Poseidon hashing convention: sort elements before hashing
                        let mut hash_data = ArrayTrait::new();
                        // Cairo 2.0 uses u256 for comparisons since felt252 comparison requires range checks
                        let current_u256: u256 = current_hash.into();
                        let proof_u256: u256 = proof_element.into();
                        
                        if current_u256 < proof_u256 {
                            hash_data.append(current_hash);
                            hash_data.append(proof_element);
                        } else {
                            hash_data.append(proof_element);
                            hash_data.append(current_hash);
                        }
                        current_hash = poseidon_hash_span(hash_data.span());
                    },
                    Option::None => {
                        break;
                    }
                };
            };
            
            current_hash == root
        }
    }
}
