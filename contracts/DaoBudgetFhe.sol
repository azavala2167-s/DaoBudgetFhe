pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DaoBudgetFhe is ZamaEthereumConfig {
    
    struct BudgetProposal {
        string department;              
        euint32 encryptedAmount;       
        uint256 publicCategory;        
        uint256 publicPriority;        
        string justification;          
        address creator;               
        uint256 timestamp;             
        uint32 decryptedAmount; 
        bool isApproved; 
    }
    

    mapping(string => BudgetProposal) public budgetProposals;
    
    string[] public proposalIds;
    
    event BudgetProposalCreated(string indexed proposalId, address indexed creator);
    event DecryptionApproved(string indexed proposalId, uint32 decryptedAmount);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createBudgetProposal(
        string calldata proposalId,
        string calldata department,
        externalEuint32 encryptedAmount,
        bytes calldata inputProof,
        uint256 publicCategory,
        uint256 publicPriority,
        string calldata justification
    ) external {
        require(bytes(budgetProposals[proposalId].department).length == 0, "Proposal already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAmount, inputProof)), "Invalid encrypted input");
        
        budgetProposals[proposalId] = BudgetProposal({
            department: department,
            encryptedAmount: FHE.fromExternal(encryptedAmount, inputProof),
            publicCategory: publicCategory,
            publicPriority: publicPriority,
            justification: justification,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedAmount: 0,
            isApproved: false
        });
        
        FHE.allowThis(budgetProposals[proposalId].encryptedAmount);
        
        FHE.makePubliclyDecryptable(budgetProposals[proposalId].encryptedAmount);
        
        proposalIds.push(proposalId);
        
        emit BudgetProposalCreated(proposalId, msg.sender);
    }
    
    function approveDecryption(
        string calldata proposalId, 
        bytes memory abiEncodedClearAmount,
        bytes memory decryptionProof
    ) external {
        require(bytes(budgetProposals[proposalId].department).length > 0, "Proposal does not exist");
        require(!budgetProposals[proposalId].isApproved, "Data already approved");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(budgetProposals[proposalId].encryptedAmount);
        
        FHE.checkSignatures(cts, abiEncodedClearAmount, decryptionProof);
        
        uint32 decodedAmount = abi.decode(abiEncodedClearAmount, (uint32));
        
        budgetProposals[proposalId].decryptedAmount = decodedAmount;
        budgetProposals[proposalId].isApproved = true;
        
        emit DecryptionApproved(proposalId, decodedAmount);
    }
    
    function getEncryptedAmount(string calldata proposalId) external view returns (euint32) {
        require(bytes(budgetProposals[proposalId].department).length > 0, "Proposal does not exist");
        return budgetProposals[proposalId].encryptedAmount;
    }
    
    function getBudgetProposal(string calldata proposalId) external view returns (
        string memory department,
        uint256 publicCategory,
        uint256 publicPriority,
        string memory justification,
        address creator,
        uint256 timestamp,
        bool isApproved,
        uint32 decryptedAmount
    ) {
        require(bytes(budgetProposals[proposalId].department).length > 0, "Proposal does not exist");
        BudgetProposal storage data = budgetProposals[proposalId];
        
        return (
            data.department,
            data.publicCategory,
            data.publicPriority,
            data.justification,
            data.creator,
            data.timestamp,
            data.isApproved,
            data.decryptedAmount
        );
    }
    
    function getAllProposalIds() external view returns (string[] memory) {
        return proposalIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}