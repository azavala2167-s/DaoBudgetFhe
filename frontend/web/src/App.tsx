import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface BudgetProposal {
  id: string;
  name: string;
  encryptedValueHandle?: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [proposals, setProposals] = useState<BudgetProposal[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingProposal, setCreatingProposal] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newProposalData, setNewProposalData] = useState({ 
    name: "", 
    budgetAmount: "", 
    department: "",
    description: "" 
  });
  const [selectedProposal, setSelectedProposal] = useState<BudgetProposal | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("all");
  const [stats, setStats] = useState({
    total: 0,
    verified: 0,
    totalBudget: 0,
    avgAmount: 0
  });
  const [userHistory, setUserHistory] = useState<Array<{action: string, timestamp: number, proposalId?: string}>>([]);
  const [announcements, setAnnouncements] = useState<Array<{title: string, content: string, date: string}>>([
    { title: "Platform Update", content: "FHE encryption upgraded to v2.1", date: "2024-01-15" },
    { title: "Maintenance", content: "System maintenance scheduled for Jan 20", date: "2024-01-10" }
  ]);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadData = async () => {
      try {
        await loadProposals();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [isConnected]);

  const loadProposals = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setProposals([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const proposalsList: BudgetProposal[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          proposalsList.push({
            id: businessId,
            name: businessData.name,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading proposal:', e);
        }
      }
      setProposals(proposalsList);
      updateStats(proposalsList);
    } catch (e) {
      console.error('Failed to load proposals:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load proposals" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setProposals([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (proposalsList: BudgetProposal[]) => {
    const total = proposalsList.length;
    const verified = proposalsList.filter(p => p.isVerified).length;
    const totalBudget = proposalsList.reduce((sum, p) => sum + (p.decryptedValue || 0), 0);
    const avgAmount = total > 0 ? totalBudget / total : 0;
    
    setStats({ total, verified, totalBudget, avgAmount });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create proposals" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initialization in progress" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createProposal = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingProposal(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating budget proposal with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const budgetValue = parseInt(newProposalData.budgetAmount) || 0;
      const businessId = `proposal-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, budgetValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newProposalData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newProposalData.department) || 0,
        0,
        newProposalData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      addUserHistory("Created proposal", businessId);
      setTransactionStatus({ visible: true, status: "success", message: "Proposal created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadProposals();
      setShowCreateModal(false);
      setNewProposalData({ name: "", budgetAmount: "", department: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingProposal(false); 
    }
  };

  const handleDecryptClick = async (proposalId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptProposal(proposalId);
  };

  const decryptProposal = async (proposalId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(proposalId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(proposalId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(proposalId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      addUserHistory("Decrypted proposal", proposalId);
      await loadProposals();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadProposals();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: isAvailable ? "System is available" : "System unavailable" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      console.error('Availability check failed:', e);
    }
  };

  const addUserHistory = (action: string, proposalId?: string) => {
    setUserHistory(prev => [{
      action,
      timestamp: Date.now(),
      proposalId
    }, ...prev.slice(0, 9)]);
  };

  const filteredProposals = proposals.filter(proposal => {
    const matchesSearch = proposal.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         proposal.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesDepartment = filterDepartment === "all" || 
                            proposal.publicValue1.toString() === filterDepartment;
    return matchesSearch && matchesDepartment;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="wood-spinner"></div>
      <p>Loading encrypted budgeting platform...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>DaoBudgetFHE</h1>
          <p>Confidential DAO Budgeting</p>
        </div>
        
        <div className="header-actions">
          <button onClick={handleCheckAvailability} className="check-btn">
            Check System
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Proposal
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>Connect wallet to enable:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Encrypted Proposals</h4>
                    <p>Create FHE-encrypted budget requests</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Privacy Voting</h4>
                    <p>Participate in confidential budget votes</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Data Access</h4>
                    <p>Decrypt and verify on-chain data</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="left-panel">
          <div className="stats-panel wood-panel">
            <h3>Budget Statistics</h3>
            <div className="stat-item">
              <span>Total Proposals</span>
              <strong>{stats.total}</strong>
            </div>
            <div className="stat-item">
              <span>Verified Data</span>
              <strong>{stats.verified}/{stats.total}</strong>
            </div>
            <div className="stat-item">
              <span>Total Budget</span>
              <strong>{stats.totalBudget}</strong>
            </div>
            <div className="stat-item">
              <span>Average Amount</span>
              <strong>{stats.avgAmount.toFixed(1)}</strong>
            </div>
          </div>
          
          <div className="search-panel wood-panel">
            <h3>Search & Filter</h3>
            <input
              type="text"
              placeholder="Search proposals..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <select 
              value={filterDepartment}
              onChange={(e) => setFilterDepartment(e.target.value)}
              className="filter-select"
            >
              <option value="all">All Departments</option>
              <option value="1">Engineering</option>
              <option value="2">Marketing</option>
              <option value="3">Operations</option>
              <option value="4">Research</option>
            </select>
          </div>
          
          <div className="history-panel wood-panel">
            <h3>Your Activity</h3>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <p className="empty-history">No recent activity</p>
              ) : (
                userHistory.map((item, index) => (
                  <div key={index} className="history-item">
                    <span className="history-action">{item.action}</span>
                    <span className="history-time">
                      {new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        
        <div className="center-panel">
          <div className="proposals-section">
            <div className="section-header">
              <h2>Budget Proposals</h2>
              <div className="header-actions">
                <button 
                  onClick={loadProposals} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only Mode</h4>
                  <p>Connect wallet to enable:</p>
                  <ul>
                    <li>• Create encrypted proposals</li>
                    <li>• Decrypt and verify data</li>
                    <li>• Privacy voting features</li>
                  </ul>
                </div>
              </div>
            )}
            
            <div className="proposals-list">
              {filteredProposals.length === 0 ? (
                <div className="no-proposals">
                  <p>No proposals found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                    title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                  >
                    {!isConnected ? "Connect Wallet to Create" : "Create First Proposal"}
                  </button>
                </div>
              ) : filteredProposals.map((proposal) => (
                <div 
                  className={`proposal-item ${selectedProposal?.id === proposal.id ? "selected" : ""} ${proposal.isVerified ? "verified" : ""}`} 
                  key={proposal.id}
                  onClick={() => setSelectedProposal(proposal)}
                >
                  <div className="proposal-title">{proposal.name}</div>
                  <div className="proposal-meta">
                    <span>Dept: {proposal.publicValue1}</span>
                    <span>Created: {new Date(proposal.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="proposal-status">
                    {proposal.isVerified ? 
                      `✅ Verified: ${proposal.decryptedValue}` : 
                      "🔐 Encrypted"}
                  </div>
                  <div className="proposal-creator">By: {proposal.creator.substring(0, 6)}...{proposal.creator.substring(38)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        
        <div className="right-panel">
          <div className="announcements-panel wood-panel">
            <h3>System Announcements</h3>
            <div className="announcements-list">
              {announcements.map((announcement, index) => (
                <div key={index} className="announcement-item">
                  <div className="announcement-header">
                    <strong>{announcement.title}</strong>
                    <span className="announcement-date">{announcement.date}</span>
                  </div>
                  <p className="announcement-content">{announcement.content}</p>
                </div>
              ))}
            </div>
          </div>
          
          <div className="chart-panel wood-panel">
            <h3>Budget Distribution</h3>
            <div className="chart-container">
              {filteredProposals.slice(0, 5).map((proposal, index) => {
                const height = proposal.decryptedValue ? Math.min(100, proposal.decryptedValue / 10) : 20;
                return (
                  <div key={index} className="chart-bar-wrapper">
                    <div 
                      className="chart-bar" 
                      style={{ height: `${height}%` }}
                      title={`${proposal.name}: ${proposal.decryptedValue || 'Encrypted'}`}
                    >
                      <span className="chart-label">{proposal.name.substring(0, 3)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="chart-legend">
              <span>Encrypted values shown when decrypted</span>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateProposal 
          onSubmit={createProposal} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingProposal} 
          proposalData={newProposalData} 
          setProposalData={setNewProposalData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedProposal && (
        <ProposalDetailModal 
          proposal={selectedProposal} 
          onClose={() => { 
            setSelectedProposal(null); 
          }} 
          decryptData={() => handleDecryptClick(selectedProposal.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="wood-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateProposal: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  proposalData: any;
  setProposalData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, proposalData, setProposalData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'budgetAmount' || name === 'department') {
      const intValue = value.replace(/[^\d]/g, '');
      setProposalData({ ...proposalData, [name]: intValue });
    } else {
      setProposalData({ ...proposalData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-proposal-modal">
        <div className="modal-header">
          <h2>New Budget Proposal</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Budget amount encrypted with Zama FHE 🔐 (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Proposal Name *</label>
            <input 
              type="text" 
              name="name" 
              value={proposalData.name} 
              onChange={handleChange} 
              placeholder="Enter proposal name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Budget Amount (Integer) *</label>
            <input 
              type="number" 
              name="budgetAmount" 
              value={proposalData.budgetAmount} 
              onChange={handleChange} 
              placeholder="Enter amount..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Department ID (1-4) *</label>
            <input 
              type="number" 
              min="1" 
              max="4" 
              name="department" 
              value={proposalData.department} 
              onChange={handleChange} 
              placeholder="Department ID..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={proposalData.description} 
              onChange={handleChange} 
              placeholder="Describe the budget proposal..."
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !proposalData.name || !proposalData.budgetAmount || !proposalData.department} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Proposal"}
          </button>
        </div>
      </div>
    </div>
  );
};

const ProposalDetailModal: React.FC<{
  proposal: BudgetProposal;
  onClose: () => void;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ proposal, onClose, decryptData, isConnected, isFhevmInitialized }) => {
  const [isDecrypting, setIsDecrypting] = useState(false);

  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    
    setIsDecrypting(true);
    try {
      await decryptData();
    } finally {
      setIsDecrypting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="proposal-detail-modal">
        <div className="modal-header">
          <h2>Proposal Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="proposal-info">
            <div className="info-item">
              <span>Proposal Name:</span>
              <strong>{proposal.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{proposal.creator.substring(0, 6)}...{proposal.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(proposal.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Department:</span>
              <strong>{proposal.publicValue1}</strong>
            </div>
            <div className="info-item">
              <span>Description:</span>
              <p>{proposal.description}</p>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Budget Data</h3>
            
            <div className="data-row">
              <div className="data-label">Budget Amount:</div>
              <div className="data-value">
                {proposal.isVerified ? 
                  `${proposal.decryptedValue} (Verified)` : 
                  "🔐 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${proposal.isVerified ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Decrypting..."
                  ) : proposal.isVerified ? (
                    "✅ Verified"
                  ) : (
                    "🔓 Decrypt"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Protection</strong>
                <p>Budget amount encrypted on-chain. Decrypt to reveal actual value.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Connect wallet for decryption</p>
                )}
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!proposal.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Decrypting..." : "Decrypt & Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;