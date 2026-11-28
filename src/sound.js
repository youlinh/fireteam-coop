export class RadioAudio {
  constructor(settings) { this.settings=settings; this.context=null; this.nextShot=0; this.nextFoot=0; }
  unlock(){
    if (!this.settings.sound) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!this.context) {
        this.context=new Audio();
        const length=Math.ceil(this.context.sampleRate*.24);
        this.noise=this.context.createBuffer(1,length,this.context.sampleRate);
        const data=this.noise.getChannelData(0);
        for(let i=0;i<length;i++) data[i]=Math.random()*2-1;
      }
      if(this.context.state==='suspended') this.context.resume().catch(()=>{});
    } catch {}
  }
  tone(freq,end,duration,volume,type='sine',delay=0){
    const c=this.context;if(!this.settings.sound||!c||c.state!=='running') return;
    const t=c.currentTime+delay,osc=c.createOscillator(),gain=c.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+duration);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume*this.settings.volume/100),t+.008);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain);gain.connect(c.destination);osc.start(t);osc.stop(t+duration+.01);
  }
  burst(duration,frequency,volume){
    const c=this.context;if(!this.settings.sound||!c||c.state!=='running')return;
    const t=c.currentTime,src=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    src.buffer=this.noise;filter.type='lowpass';filter.frequency.setValueAtTime(frequency,t);filter.frequency.exponentialRampToValueAtTime(170,t+duration);
    gain.gain.setValueAtTime(Math.max(.0002,volume*this.settings.volume/100),t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    src.connect(filter);filter.connect(gain);gain.connect(c.destination);src.start();src.stop(t+duration+.007);
  }
  click(){this.tone(560,460,.055,.034,'triangle');}
  radio(){this.tone(720,720,.073,.049,'sine');this.tone(990,990,.083,.043,'sine',.085);}
  shot(weapon){const t=performance.now();if(t<this.nextShot)return;this.nextShot=t+(weapon==='mg'?93:125);this.burst(.13,weapon==='smg'?2600:1650,.18);this.tone(weapon==='mg'?125:153,42,.11,.14,'triangle');}
  foot(){const t=performance.now();if(t<this.nextFoot)return;this.nextFoot=t+370;this.burst(.052,430,.04);}
  finish(won){[0,1,2].forEach(i=>this.tone((won?380:380)*(won?1+i*.3:1-i*.15),(won?450:315)*(won?1+i*.3:1-i*.15),.18,.06,'triangle',i*.15));}
}
