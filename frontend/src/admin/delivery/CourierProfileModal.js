import React, { useState } from 'react';

const CourierProfileModal = ({ 
  courier, 
  documents = [], 
  documentsLoading = false,
  isOpen = false, 
  onClose,
  onApprove,
  onReject,
  onRequestInfo,
  onRequestResubmission,
  onViewDocument,
  onDownloadDocument,
  onHistory
}) => {
  const [activeTab, setActiveTab] = useState('personal');

  if (!isOpen || !courier) return null;

  const statusColors = {
    approved: '#27ae60',
    pending: '#f39c12',
    rejected: '#c0392b',
    requested_info: '#3498db',
    expired: '#e74c3c',
    replacement_required: '#f39c12'
  };

  const formatDocumentSummary = (docs) => {
    const counts = {
      approved: 0,
      pending: 0,
      rejected: 0,
      expired: 0,
      missing: 0,
      replacement_required: 0,
      information_requested: 0,
    };

    docs.forEach((doc) => {
      const status = String(doc.status || 'missing').toLowerCase();
      if (counts[status] !== undefined) {
        counts[status]++;
      }
    });

    const parts = [];
    if (counts.approved > 0) parts.push(`${counts.approved} approved`);
    if (counts.pending > 0) parts.push(`${counts.pending} pending`);
    if (counts.rejected > 0) parts.push(`${counts.rejected} rejected`);
    if (counts.expired > 0) parts.push(`${counts.expired} expired`);
    if (counts.replacement_required > 0) parts.push(`${counts.replacement_required} resubmit req`);
    if (counts.information_requested > 0) parts.push(`${counts.information_requested} info req`);
    if (counts.missing > 0) parts.push(`${counts.missing} missing`);

    return parts.length > 0 ? parts.join(', ') : 'No documents';
  };

  const renderDocumentCard = (doc) => {
    const status = String(doc.status || 'missing').toLowerCase();
    const isPending = status === 'pending';
    const isApproved = status === 'approved';
    const isRejected = status === 'rejected';
    const isRequestedInfo = status === 'requested_info';

    return (
      <div key={doc.id} className="document-card">
        <div className="document-header">
          <div className="document-type">{doc.type}</div>
          <span 
            className="document-status-badge"
            style={{ backgroundColor: statusColors[status] }}
          >
            {status.replace('_', ' ')}
          </span>
        </div>
        
        <div className="document-info">
          <div className="document-file-name">📄 {doc.file_name || doc.fileName}</div>
          <div className="document-uploaded-at">📅 {doc.uploaded_at || doc.uploadedAt}</div>
          {doc.reviewer && (
            <div className="document-reviewed-by">
              ✅ Approved by {doc.reviewer} on {doc.reviewed_at || doc.reviewedAt}
              {doc.notes && <div className="document-notes">📝 Notes: {doc.notes}</div>}
            </div>
          )}
        </div>

        <div className="document-actions">
          <button 
            className="action-button view"
            onClick={() => onViewDocument?.(doc)}
          >
            📄 View
          </button>
          <button 
            className="action-button download"
            onClick={() => onDownloadDocument?.(doc)}
          >
            ⬇️ Download
          </button>
          {isPending && (
            <>
              <button 
                className="action-button approve"
                onClick={() => onApprove?.(doc)}
              >
                ✅ Approve
              </button>
              <button 
                className="action-button reject"
                onClick={() => onReject?.(doc)}
              >
                ❌ Reject
              </button>
              <button 
                className="action-button request-info"
                onClick={() => onRequestInfo?.(doc)}
              >
                📝 Request Info
              </button>
              <button 
                className="action-button request-resubmission"
                onClick={() => onRequestResubmission?.(doc)}
              >
                🔄 Request Resubmission
              </button>
            </>
          )}
          <button 
            className="action-button history"
            onClick={() => onHistory?.(doc)}
          >
            📜 History
          </button>
        </div>
      </div>
    );
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'personal':
        return (
          <div className="profile-section">
            <h3>👤 Personal Information</h3>
            <div className="profile-grid">
              <div className="profile-field">
                <label>Full Name</label>
                <span>{courier.full_name || courier.fullName || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Email</label>
                <span>{courier.email || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Phone</label>
                <span>{courier.phone_number || courier.phone || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Working City</label>
                <span>{courier.city_name || courier.workingCity || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Courier Type</label>
                <span>{courier.courier_type || courier.courierType || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Account Status</label>
                <span 
                  className={`status-badge ${courier.courier_status?.replace(' ', '_') || courier.status?.replace(' ', '_') || 'pending'}`}
                >
                  {courier.courier_status_label || courier.courier_status || courier.status || 'Pending'}
                </span>
              </div>
            </div>
          </div>
        );
      
      case 'vehicle':
        return (
          <div className="profile-section">
            <h3>🚲 Vehicle Information</h3>
            <div className="profile-grid">
              <div className="profile-field">
                <label>Vehicle Type</label>
                <span>{courier.vehicle_type || courier.vehicleType || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Brand</label>
                <span>{courier.vehicle_brand || courier.vehicleBrand || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Model</label>
                <span>{courier.vehicle_model || courier.vehicleModel || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Year</label>
                <span>{courier.vehicle_year || courier.vehicleYear || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Plate Number</label>
                <span>{courier.plate_number || courier.plateNumber || 'N/A'}</span>
              </div>
            </div>
          </div>
        );
      
      case 'documents':
        return (
          <div className="profile-section">
            <h3>📄 Documents & Verification</h3>
            <div className="documents-summary">
              <div className="summary-text">
                {formatDocumentSummary(documents)}
              </div>
              <div className="documents-list">
                {documentsLoading ? (
                  <div className="loading-documents">Loading documents...</div>
                ) : documents.length > 0 ? (
                  documents.map(doc => renderDocumentCard(doc))
                ) : (
                  <div className="no-documents">No documents uploaded yet</div>
                )}
              </div>
            </div>
          </div>
        );
      
      case 'account':
        return (
          <div className="profile-section">
            <h3>🔑 Account Status</h3>
            <div className="profile-grid">
              <div className="profile-field">
                <label>Current Status</label>
                <span 
                  className={`status-badge ${courier.courier_status?.replace(' ', '_') || courier.status?.replace(' ', '_') || 'pending'}`}
                >
                  {courier.courier_status_label || courier.courier_status || courier.status || 'Pending'}
                </span>
              </div>
              <div className="profile-field">
                <label>Created At</label>
                <span>{courier.created_at || courier.createdAt || 'N/A'}</span>
              </div>
              <div className="profile-field">
                <label>Last Updated</label>
                <span>{courier.updated_at || courier.updatedAt || 'N/A'}</span>
              </div>
            </div>
          </div>
        );
      
      case 'activity':
        return (
          <div className="profile-section">
            <h3>📊 Activity History</h3>
            <div className="activity-list">
              <div className="activity-item">
                <span className="activity-time">2024-01-20 14:30</span>
                <span className="activity-description">Completed 15 deliveries</span>
              </div>
              <div className="activity-item">
                <span className="activity-time">2024-01-19 09:15</span>
                <span className="activity-description">Started shift in {courier.city_name || 'N/A'}</span>
              </div>
              <div className="activity-item">
                <span className="activity-time">2024-01-18 16:45</span>
                <span className="activity-description">Document approval completed</span>
              </div>
              <div className="activity-item">
                <span className="activity-time">2024-01-15 10:00</span>
                <span className="activity-description">Account created and verified</span>
              </div>
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content courier-profile" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Courier Profile</h2>
          <button className="close-button" onClick={onClose}>×</button>
        </div>

        <div className="modal-tabs">
          <button 
            className={`tab-button ${activeTab === 'personal' ? 'active' : ''}`}
            onClick={() => setActiveTab('personal')}
          >
            👤 Personal
          </button>
          <button 
            className={`tab-button ${activeTab === 'vehicle' ? 'active' : ''}`}
            onClick={() => setActiveTab('vehicle')}
          >
            🚲 Vehicle
          </button>
          <button 
            className={`tab-button ${activeTab === 'documents' ? 'active' : ''}`}
            onClick={() => setActiveTab('documents')}
          >
            📄 Documents
          </button>
          <button 
            className={`tab-button ${activeTab === 'account' ? 'active' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            🔑 Account
          </button>
          <button 
            className={`tab-button ${activeTab === 'activity' ? 'active' : ''}`}
            onClick={() => setActiveTab('activity')}
          >
            📊 Activity
          </button>
        </div>

        <div className="modal-body">
          {renderTabContent()}
        </div>

        <div className="modal-footer">
          <button className="close-modal-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default CourierProfileModal;