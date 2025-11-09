// Voice Seats System with Agora Voice Chat
try {
    console.log(' Loading Agora Voice System...');
    
    // Agora Configuration
    const AGORA_CONFIG = {
        appId: "b7ad0ea67d10461ea9d4e0e509c616b3", // Your Agora App ID
        token: "f7f28ff557674a5ba19410ce4ef9a5b3", // Your Agora Token
        channel: "voice_chat_room"
    };

    class AgoraVoiceSeats {
        constructor() {
            this.seats = [];
            this.currentSeat = null;
            this.localStream = null;
            this.agoraClient = null;
            this.localAudioTrack = null;
            this.remoteUsers = new Map();
            this.initialized = false;
        }

        async init() {
            if (this.initialized) return;
            
            console.log(' Initializing Agora voice system...');
            await this.loadAgoraSDK();
            this.createUI();
            this.setupAgora();
            this.setupFirebaseListeners();
            this.initialized = true;
            console.log(' Agora voice system ready!');
        }

        async loadAgoraSDK() {
            return new Promise((resolve, reject) => {
                if (window.AgoraRTC) {
                    resolve();
                    return;
                }

                const script = document.createElement('script');
                script.src = 'https://download.agora.io/sdk/release/AgoraRTC_N-4.18.2.js';
                script.onload = () => {
                    console.log(' Agora SDK loaded');
                    resolve();
                };
                script.onerror = () => {
                    console.log(' Failed to load Agora SDK');
                    reject();
                };
                document.head.appendChild(script);
            });
        }

        async setupAgora() {
            try {
                if (!window.AgoraRTC) {
                    console.log(' Agora SDK not available, using fallback mode');
                    return;
                }

                this.agoraClient = AgoraRTC.createClient({ 
                    mode: "rtc", 
                    codec: "vp8" 
                });

                // Setup event handlers
                this.setupAgoraEvents();
                console.log(' Agora client created');

            } catch (error) {
                console.error('Agora setup error:', error);
            }
        }

        setupAgoraEvents() {
            if (!this.agoraClient) return;

            this.agoraClient.on("user-published", async (user, mediaType) => {
                await this.agoraClient.subscribe(user, mediaType);
                if (mediaType === "audio") {
                    user.audioTrack.play();
                    this.remoteUsers.set(user.uid, user);
                    this.showMessage(`User ${user.uid} joined voice`);
                }
            });

            this.agoraClient.on("user-unpublished", (user) => {
                this.remoteUsers.delete(user.uid);
                this.showMessage(`User ${user.uid} left voice`);
            });

            this.agoraClient.on("connection-state-change", (state) => {
                console.log(` Agora connection: ${state}`);
            });
        }

        async joinAgoraChannel() {
            try {
                if (!this.agoraClient) return false;

                const user = firebase.auth().currentUser;
                const uid = user ? user.uid : Math.floor(Math.random() * 10000);

                await this.agoraClient.join(
                    AGORA_CONFIG.appId,
                    AGORA_CONFIG.channel,
                    AGORA_CONFIG.token,
                    uid
                );
                
                console.log(' Joined Agora channel');

                // Create and publish local audio track
                this.localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack();
                await this.agoraClient.publish([this.localAudioTrack]);
                
                console.log(' Published audio track');
                return true;

            } catch (error) {
                console.error(' Agora join error:', error);
                return false;
            }
        }

        async leaveAgoraChannel() {
            try {
                if (this.localAudioTrack) {
                    this.localAudioTrack.close();
                    this.localAudioTrack = null;
                }
                
                if (this.agoraClient) {
                    await this.agoraClient.leave();
                }
                
                this.remoteUsers.clear();
                console.log(' Left Agora channel');
            } catch (error) {
                console.error('Agora leave error:', error);
            }
        }

        createUI() {
            // Create main container
            const container = document.createElement('div');
            container.id = 'agoraVoiceContainer';
            container.innerHTML = `
                <h3> Live Voice Chat</h3>
                <div class="voice-stats">
                    <span>Users: <span id="userCount">0</span>/5</span>
                    <span>Status: <span id="voiceStatus">Ready</span></span>
                </div>
            `;
            container.style.cssText = `
                max-width: 800px;
                margin: 20px auto;
                padding: 25px;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                border-radius: 20px;
                color: white;
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                box-shadow: 0 15px 35px rgba(0,0,0,0.3);
            `;

            // Create seats grid
            const seatsGrid = document.createElement('div');
            seatsGrid.id = 'seatsGrid';
            seatsGrid.style.cssText = `
                display: grid;
                grid-template-columns: repeat(2, 1fr);
                gap: 20px;
                margin: 25px 0;
            `;

            for (let i = 1; i <= 5; i++) {
                const seat = document.createElement('div');
                seat.id = `agoraSeat${i}`;
                seat.className = 'agora-seat';
                seat.innerHTML = `
                    <div class="seat-content">
                        <div class="seat-avatar">
                            <i class="fas fa-user"></i>
                        </div>
                        <div class="seat-details">
                            <div class="seat-name">Seat ${i}</div>
                            <div class="seat-status">Available</div>
                        </div>
                        <div class="voice-indicator">
                            <div class="level-bar" id="level${i}"></div>
                        </div>
                        <div class="seat-controls">
                            <button class="btn-mic" onclick="agoraVoice.toggleMic('seat${i}')">
                                <i class="fas fa-microphone"></i>
                            </button>
                            <button class="btn-kick" onclick="agoraVoice.kickUser('seat${i}')">
                                <i class="fas fa-user-slash"></i>
                            </button>
                        </div>
                    </div>
                `;
                seatsGrid.appendChild(seat);

                this.seats.push({
                    id: `seat${i}`,
                    element: seat,
                    occupied: false,
                    userId: null,
                    username: null,
                    avatar: null,
                    muted: false,
                    talking: false,
                    agoraUid: null
                });
            }

            container.appendChild(seatsGrid);
            this.createJoinButton();
            document.body.appendChild(container);
            this.applyStyles();
        }

        createJoinButton() {
            const btn = document.createElement('button');
            btn.id = 'agoraJoinBtn';
            btn.innerHTML = '<i class="fas fa-microphone"></i> Join Voice Chat';
            btn.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                padding: 15px 25px;
                background: linear-gradient(135deg, #4CAF50, #45a049);
                color: white;
                border: none;
                border-radius: 25px;
                cursor: pointer;
                font-size: 16px;
                font-weight: bold;
                z-index: 1000;
                box-shadow: 0 5px 15px rgba(76,175,80,0.3);
                transition: all 0.3s ease;
                display: flex;
                align-items: center;
                gap: 10px;
            `;
            btn.onclick = () => this.toggleVoice();
            document.body.appendChild(btn);
        }

        applyStyles() {
            const style = document.createElement('style');
            style.textContent = `
                .voice-stats {
                    display: flex;
                    justify-content: space-between;
                    background: rgba(255,255,255,0.1);
                    padding: 10px 15px;
                    border-radius: 10px;
                    margin-bottom: 20px;
                    font-size: 14px;
                }

                .agora-seat {
                    background: rgba(255,255,255,0.1);
                    backdrop-filter: blur(10px);
                    border: 2px solid rgba(255,255,255,0.2);
                    border-radius: 15px;
                    padding: 20px;
                    transition: all 0.3s ease;
                }

                .agora-seat.occupied {
                    border-color: #4CAF50;
                    background: rgba(76,175,80,0.2);
                    transform: translateY(-5px);
                }

                .agora-seat.muted {
                    border-color: #FF9800;
                    background: rgba(255,152,0,0.2);
                }

                .agora-seat.talking {
                    border-color: #2196F3;
                    background: rgba(33,150,243,0.3);
                    animation: pulse 1.5s infinite;
                    box-shadow: 0 0 20px rgba(33,150,243,0.5);
                }

                @keyframes pulse {
                    0% { transform: scale(1); box-shadow: 0 0 20px rgba(33,150,243,0.5); }
                    50% { transform: scale(1.02); box-shadow: 0 0 30px rgba(33,150,243,0.8); }
                    100% { transform: scale(1); box-shadow: 0 0 20px rgba(33,150,243,0.5); }
                }

                .seat-content {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 12px;
                }

                .seat-avatar {
                    width: 60px;
                    height: 60px;
                    border-radius: 50%;
                    background: rgba(255,255,255,0.2);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 24px;
                    border: 3px solid rgba(255,255,255,0.3);
                }

                .seat-details {
                    text-align: center;
                }

                .seat-name {
                    font-weight: bold;
                    font-size: 16px;
                    margin-bottom: 5px;
                }

                .seat-status {
                    font-size: 12px;
                    opacity: 0.8;
                }

                .voice-indicator {
                    width: 100%;
                    height: 6px;
                    background: rgba(255,255,255,0.2);
                    border-radius: 3px;
                    overflow: hidden;
                }

                .level-bar {
                    height: 100%;
                    background: linear-gradient(90deg, #4CAF50, #8BC34A);
                    width: 0%;
                    transition: width 0.2s ease;
                    border-radius: 3px;
                }

                .seat-controls {
                    display: flex;
                    gap: 10px;
                }

                .btn-mic, .btn-kick {
                    width: 40px;
                    height: 40px;
                    border: none;
                    border-radius: 50%;
                    cursor: pointer;
                    font-size: 14px;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .btn-mic {
                    background: #FF9800;
                    color: white;
                }

                .btn-mic:hover {
                    background: #F57C00;
                    transform: scale(1.1);
                }

                .btn-kick {
                    background: #F44336;
                    color: white;
                }

                .btn-kick:hover {
                    background: #D32F2F;
                    transform: scale(1.1);
                }

                #agoraJoinBtn:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 8px 25px rgba(76,175,80,0.4);
                }

                #agoraJoinBtn.joined {
                    background: linear-gradient(135deg, #F44336, #D32F2F);
                }

                .agora-notification {
                    position: fixed;
                    top: 20px;
                    left: 50%;
                    transform: translateX(-50%);
                    padding: 15px 25px;
                    background: #333;
                    color: white;
                    border-radius: 10px;
                    z-index: 10000;
                    box-shadow: 0 5px 15px rgba(0,0,0,0.3);
                    font-weight: bold;
                }
            `;
            document.head.appendChild(style);
        }

        async toggleVoice() {
            const btn = document.getElementById('agoraJoinBtn');
            
            if (this.currentSeat) {
                await this.leaveSeat();
                btn.innerHTML = '<i class="fas fa-microphone"></i> Join Voice Chat';
                btn.classList.remove('joined');
            } else {
                await this.joinSeat();
            }
        }

        async joinSeat() {
            const btn = document.getElementById('agoraJoinBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connecting...';

            try {
                const availableSeat = this.seats.find(seat => !seat.occupied);
                if (!availableSeat) {
                    this.showMessage('No available seats', 'error');
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fas fa-microphone"></i> Join Voice Chat';
                    return;
                }

                const user = firebase.auth().currentUser;
                if (!user) {
                    this.showMessage('Please login first', 'error');
                    return;
                }

                // Join Agora channel
                const agoraConnected = await this.joinAgoraChannel();
                if (!agoraConnected) {
                    this.showMessage('Voice service unavailable', 'warning');
                }

                // Update seat
                availableSeat.occupied = true;
                availableSeat.userId = user.uid;
                availableSeat.username = user.displayName || 'User';
                availableSeat.avatar = user.photoURL;
                availableSeat.muted = false;

                this.updateSeatDisplay(availableSeat);
                this.currentSeat = availableSeat.id;

                // Save to Firebase
                await this.saveSeatToFirebase(availableSeat);

                btn.innerHTML = '<i class="fas fa-microphone-slash"></i> Leave Voice';
                btn.classList.add('joined');
                this.showMessage('Joined voice chat!', 'success');

                // Start voice level simulation
                this.startVoiceSimulation();

            } catch (error) {
                console.error('Join error:', error);
                this.showMessage('Failed to join voice', 'error');
            } finally {
                btn.disabled = false;
            }
        }

        async leaveSeat() {
            if (!this.currentSeat) return;

            const seat = this.seats.find(s => s.id === this.currentSeat);
            if (seat) {
                // Leave Agora channel
                await this.leaveAgoraChannel();

                // Update seat
                seat.occupied = false;
                seat.userId = null;
                seat.username = null;
                seat.avatar = null;
                seat.muted = false;
                seat.talking = false;

                this.updateSeatDisplay(seat);
                this.currentSeat = null;

                // Remove from Firebase
                await this.removeSeatFromFirebase(seat.id);

                this.showMessage('Left voice chat', 'info');
            }
        }

        updateSeatDisplay(seat) {
            const seatElement = seat.element;
            seatElement.className = 'agora-seat';
            if (seat.occupied) seatElement.classList.add('occupied');
            if (seat.muted) seatElement.classList.add('muted');
            if (seat.talking) seatElement.classList.add('talking');
            
            const avatar = seatElement.querySelector('.seat-avatar');
            const name = seatElement.querySelector('.seat-name');
            const status = seatElement.querySelector('.seat-status');
            
            if (seat.occupied) {
                avatar.innerHTML = seat.avatar ? 
                    `<img src="${seat.avatar}" style="width:100%;height:100%;border-radius:50%;">` :
                    `<i class="fas fa-user"></i>`;
                name.textContent = seat.username;
                status.textContent = seat.muted ? 'Muted' : (seat.talking ? 'Talking' : 'Connected');
            } else {
                avatar.innerHTML = '<i class="fas fa-user"></i>';
                name.textContent = `Seat ${seat.id.replace('seat', '')}`;
                status.textContent = 'Available';
            }
        }

        startVoiceSimulation() {
            // Simulate voice levels for demo
            setInterval(() => {
                if (this.currentSeat) {
                    const seat = this.seats.find(s => s.id === this.currentSeat);
                    if (seat && !seat.muted) {
                        const level = Math.random() * 100;
                        const levelBar = document.getElementById(`level${seat.id.replace('seat', '')}`);
                        if (levelBar) {
                            levelBar.style.width = level + '%';
                            
                            const wasTalking = seat.talking;
                            seat.talking = level > 30;
                            
                            if (wasTalking !== seat.talking) {
                                this.updateSeatDisplay(seat);
                                this.updateTalkingState(seat);
                            }
                        }
                    }
                }
            }, 200);
        }

        async toggleMic(seatId) {
            const seat = this.seats.find(s => s.id === seatId);
            const user = firebase.auth().currentUser;
            
            if (seat && seat.occupied && seat.userId === user.uid) {
                seat.muted = !seat.muted;
                
                if (this.localAudioTrack) {
                    await this.localAudioTrack.setEnabled(!seat.muted);
                }
                
                this.updateSeatDisplay(seat);
                await this.saveSeatToFirebase(seat);
                
                this.showMessage(seat.muted ? 'Microphone muted' : 'Microphone active', 'info');
            }
        }

        setupFirebaseListeners() {
            if (!firebase.auth().currentUser) return;

            firebase.database().ref('voiceSeats').on('value', (snapshot) => {
                const seatsData = snapshot.val() || {};
                this.updateSeatsFromFirebase(seatsData);
                this.updateUserCount();
            });
        }

        updateSeatsFromFirebase(seatsData) {
            this.seats.forEach(seat => {
                const seatData = seatsData[seat.id];
                if (seatData && seatData.userId !== firebase.auth().currentUser?.uid) {
                    seat.occupied = true;
                    seat.userId = seatData.userId;
                    seat.username = seatData.username;
                    seat.avatar = seatData.avatar;
                    seat.muted = seatData.muted || false;
                    seat.talking = seatData.talking || false;
                    this.updateSeatDisplay(seat);
                }
            });
        }

        updateUserCount() {
            const occupied = this.seats.filter(seat => seat.occupied).length;
            document.getElementById('userCount').textContent = occupied;
        }

        async saveSeatToFirebase(seat) {
            try {
                await firebase.database().ref(`voiceSeats/${seat.id}`).set({
                    userId: seat.userId,
                    username: seat.username,
                    avatar: seat.avatar,
                    muted: seat.muted,
                    talking: seat.talking,
                    joinedAt: Date.now()
                });
            } catch (error) {
                console.error('Firebase save error:', error);
            }
        }

        async removeSeatFromFirebase(seatId) {
            try {
                await firebase.database().ref(`voiceSeats/${seatId}`).remove();
            } catch (error) {
                console.error('Firebase remove error:', error);
            }
        }

        showMessage(message, type = 'info') {
            const notification = document.createElement('div');
            notification.className = 'agora-notification';
            notification.style.background = type === 'success' ? '#4CAF50' : 
                                          type === 'error' ? '#F44336' : 
                                          type === 'warning' ? '#FF9800' : '#2196F3';
            notification.textContent = message;
            document.body.appendChild(notification);
            
            setTimeout(() => {
                notification.style.opacity = '0';
                notification.style.transition = 'opacity 0.5s ease';
                setTimeout(() => notification.remove(), 500);
            }, 3000);
        }
    }

    // Initialize Agora voice system
    let agoraVoice;

    function initAgoraVoice() {
        try {
            if (agoraVoice) return;
            
            agoraVoice = new AgoraVoiceSeats();
            agoraVoice.init();
            window.agoraVoice = agoraVoice;
            
        } catch (error) {
            console.error('Agora system error:', error);
        }
    }

    // Start when ready
    if (typeof firebase !== 'undefined') {
        firebase.auth().onAuthStateChanged((user) => {
            if (user) {
                setTimeout(initAgoraVoice, 1000);
            }
        });
    }

    // Fallback start
    setTimeout(initAgoraVoice, 2000);

} catch (error) {
    console.error('Global Agora system error:', error);
}