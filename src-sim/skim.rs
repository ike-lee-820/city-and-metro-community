//! Exact counterpart of sim.js metroTree (广义成本最短路 / skim).
//! No fast math, no reordered sums: f32 results are computed in f64 and rounded once,
//! matching JavaScript's Float32Array stores. Heap ties keep the original order.
use std::cell::RefCell;
const INF: f64 = 1e30;
#[inline(always)] fn get<T:Copy>(a:&[T],i:usize)->T {debug_assert!(i<a.len());unsafe{*a.get_unchecked(i)}}
#[inline(always)] fn set<T>(a:&mut[T],i:usize,v:T) {debug_assert!(i<a.len());unsafe{*a.get_unchecked_mut(i)=v;}}

enum Ord { U16(Vec<u16>), I32(Vec<i32>) }
impl Ord {
    fn len(&self)->usize {match self{Self::U16(v)=>v.len(),Self::I32(v)=>v.len()}}
    fn put(&mut self,i:usize,v:i32){match self{Self::U16(a)=>set(a,i,v as u16),Self::I32(a)=>set(a,i,v)}}
    fn ptr(&mut self)->usize {match self{Self::U16(a)=>a.as_mut_ptr() as usize,Self::I32(a)=>a.as_mut_ptr() as usize}}
}
struct Skim {
    n: usize, nn: usize, ne: usize, na: usize, rows: usize, s0: usize, wide: bool,
    out_start: Vec<i32>, out_edge: Vec<i32>, e_to: Vec<i32>, e_km: Vec<f32>, exits: Vec<i32>,
    cost: Vec<f32>, t_act: Vec<f32>, tpen: f64,
    dist: Vec<f64>, dtm: Vec<f32>, dkm: Vec<f32>,
    gt: Vec<f32>, tm: Vec<f32>, km: Vec<f32>,
    dq: Ord, order: Ord, n_ord: Vec<i32>,
    heap_k: Vec<f64>, heap_v: Vec<i32>,
}
impl Skim {
    fn new(n:usize,nn:usize,ne:usize,na:usize,rows:usize,s0:usize,wide:bool)->Self {
        let mk=||if wide{Ord::I32(vec![0;rows*nn])}else{Ord::U16(vec![0;rows*nn])};
        Self{n,nn,ne,na,rows,s0,wide,
            out_start:vec![0;nn+1],out_edge:vec![0;na],e_to:vec![0;ne],e_km:vec![0.;ne],exits:vec![0;n],
            cost:vec![0.;ne],t_act:vec![0.;ne],tpen:0.,
            dist:vec![INF;nn],dtm:vec![0.;nn],dkm:vec![0.;nn],
            gt:vec![0.;rows*n],tm:vec![0.;rows*n],km:vec![0.;rows*n],
            dq:mk(),order:mk(),n_ord:vec![0;rows],
            // Each improving arc can push at most once (sources are finalized once).
            heap_k:vec![0.;na+nn+4],heap_v:vec![0;na+nn+4]}
    }
    fn validate(&self)->bool {
        let nn=self.nn as i32;let ne=self.ne as i32;let na=self.na as i32;
        let ranges=|a:&[i32],end:i32|a.first()==Some(&0)&&a.last()==Some(&end)&&a.windows(2).all(|p|p[0]>=0&&p[0]<=p[1]);
        ranges(&self.out_start,na)&&self.out_edge.iter().all(|&i|i>=0&&i<ne)
            &&self.e_to.iter().all(|&i|i>=0&&i<nn)&&self.exits.iter().all(|&i|i>=0&&i<nn)
            &&self.e_km.iter().chain(&self.cost).chain(&self.t_act).all(|v|v.is_finite()&&*v>=0.)
            &&self.s0+self.rows<=self.n.min(self.nn)&&self.dq.len()==self.rows*self.nn
    }
    #[inline(always)]
    fn push(&mut self,count:&mut usize,key:f64,val:i32){
        let mut i=*count;*count+=1;
        while i>0{let p=(i-1)>>1;let k=get(&self.heap_k,p);if k<=key{break;}let v=get(&self.heap_v,p);set(&mut self.heap_k,i,k);set(&mut self.heap_v,i,v);i=p;}
        set(&mut self.heap_k,i,key);set(&mut self.heap_v,i,val);
    }
    fn solve(&mut self)->bool {
        if !self.validate(){return false;}
        let (n,nn,rows,s0)=(self.n,self.nn,self.rows,self.s0);
        for row in 0..rows {
            let s=s0+row;let pb=row*nn;let ob=row*n;
            self.dist.fill(INF);set(&mut self.dist,s,0.);set(&mut self.dtm,s,0.);set(&mut self.dkm,s,0.);
            let mut count=0;self.push(&mut count,0.,s as i32);
            let mut no=0i32;
            while count>0 {
                let u=get(&self.heap_v,0) as usize;let du=get(&self.heap_k,0);count-=1;
                if count>0 {
                    let key=get(&self.heap_k,count);let val=get(&self.heap_v,count);let mut i=0;
                    loop{let l=i*2+1;if l>=count{break;}let r=l+1;let c=if r<count&&get(&self.heap_k,r)<get(&self.heap_k,l){r}else{l};
                        let ck=get(&self.heap_k,c);if ck>=key{break;}let cv=get(&self.heap_v,c);set(&mut self.heap_k,i,ck);set(&mut self.heap_v,i,cv);i=c;}
                    set(&mut self.heap_k,i,key);set(&mut self.heap_v,i,val);
                }
                if du>get(&self.dist,u){continue;}
                self.order.put(pb+no as usize,u as i32);no+=1;
                let x=(du*100.).round();let q=if x>65535.{65535}else{x as i32};
                self.dq.put(pb+u,q.max(0));
                for k in get(&self.out_start,u) as usize..get(&self.out_start,u+1) as usize {
                    let e=get(&self.out_edge,k) as usize;let v=get(&self.e_to,e) as usize;
                    let nd=du+get(&self.cost,e) as f64;
                    if nd<get(&self.dist,v) {
                        set(&mut self.dist,v,nd);
                        let dt=(get(&self.dtm,u) as f64+get(&self.t_act,e) as f64) as f32;
                        let dk=(get(&self.dkm,u) as f64+get(&self.e_km,e) as f64) as f32;
                        set(&mut self.dtm,v,dt);set(&mut self.dkm,v,dk);
                        self.push(&mut count,nd,v as i32);
                    }
                }
            }
            set(&mut self.n_ord,row,no);
            for t in 0..n {
                let exit=get(&self.exits,t) as usize;
                if get(&self.dist,exit)>=INF||t==s||!(get(&self.dkm,exit)>0.) {
                    set(&mut self.gt,ob+t,INF as f32);set(&mut self.tm,ob+t,0.);set(&mut self.km,ob+t,0.);
                } else {
                    set(&mut self.gt,ob+t,(get(&self.dist,exit)-self.tpen) as f32);
                    set(&mut self.tm,ob+t,get(&self.dtm,exit));set(&mut self.km,ob+t,get(&self.dkm,exit));
                }
            }
        }
        true
    }
}
thread_local! {static SKIM: RefCell<Option<Skim>>=const {RefCell::new(None)};}
#[no_mangle]
pub extern "C" fn init(n:usize,nn:usize,ne:usize,na:usize,rows:usize,s0:usize,wide:usize)->i32 {
    if n==0||nn==0||rows==0||s0+rows>n||na>ne.saturating_mul(4)||rows>n {return 0;}
    let bytes=(nn as u64)*26+(ne as u64)*16+(na as u64)*8+(n as u64)*4+(rows as u64)*(n as u64)*12;
    if bytes>128*1024*1024{return 0;}
    SKIM.with_borrow_mut(|r|*r=Some(Skim::new(n,nn,ne,na,rows,s0,wide!=0)));1
}
#[no_mangle]
pub extern "C" fn ptr(field:u32)->usize {
    SKIM.with_borrow_mut(|r|{let Some(r)=r else{return 0;};match field {
        0=>r.out_start.as_mut_ptr() as usize,1=>r.out_edge.as_mut_ptr() as usize,2=>r.e_to.as_mut_ptr() as usize,
        3=>r.e_km.as_mut_ptr() as usize,4=>r.exits.as_mut_ptr() as usize,5=>r.cost.as_mut_ptr() as usize,
        6=>r.t_act.as_mut_ptr() as usize,7=>r.gt.as_mut_ptr() as usize,8=>r.tm.as_mut_ptr() as usize,
        9=>r.km.as_mut_ptr() as usize,10=>r.dq.ptr(),11=>r.order.ptr(),12=>r.n_ord.as_mut_ptr() as usize,_=>0}})
}
#[no_mangle]
pub extern "C" fn set_tpen(v:f64){SKIM.with_borrow_mut(|r|{if let Some(r)=r{r.tpen=v;}})}
#[no_mangle]
pub extern "C" fn solve()->i32 {SKIM.with_borrow_mut(|r|r.as_mut().is_some_and(|r|r.solve()) as i32)}

#[cfg(test)]
mod tests {
    use super::*;
    // 4-node diamond: 0->1 (1,km .1), 0->2 (1,km .2), 1->3 (1,km .3), 2->3 (1,km .4)
    fn fixture()->Skim {
        let mut r=Skim::new(2,4,4,4,2,0,false);
        r.out_start.copy_from_slice(&[0,2,3,4,4]);r.out_edge.copy_from_slice(&[0,1,2,3]);
        r.e_to.copy_from_slice(&[1,2,3,3]);r.e_km.copy_from_slice(&[0.1,0.2,0.3,0.4]);
        r.exits.copy_from_slice(&[0,3]);r.cost.fill(1.);r.t_act.fill(0.5);r.tpen=0.25;
        r
    }
    #[test] fn tree_and_skim_match_javascript_semantics() {
        let mut r=fixture();assert!(r.solve());
        assert_eq!(r.n_ord,[4,2]); // 第二行从车站 1 出发只能到达节点 1、3
        // row 0: from station 0; dq is round(dist*100)
        assert_eq!(r.dq_order_check(),(vec![0,100,100,200],vec![0,1,2,3]));
        assert_eq!(r.gt[0],INF as f32);                 // t === s
        assert_eq!(r.gt[1],(2.0_f64-0.25) as f32);
        assert_eq!(r.tm[1],1.0_f32);
        assert_eq!(r.km[1],(0.1_f32 as f64+0.3) as f32);
        // non-wide dq/order are u16
        assert!(!r.wide);
    }
    #[test] fn rejects_bad_graph() {
        let mut r=fixture();r.e_to[0]=9;assert!(!r.solve());
        r.e_to[0]=1;r.cost[0]=f32::NAN;assert!(!r.solve());
    }
    #[test] fn wide_mode_uses_i32_storage() {
        let mut r=Skim::new(2,4,4,4,1,0,true);r.out_start.copy_from_slice(&[0,2,3,4,4]);
        r.out_edge.copy_from_slice(&[0,1,2,3]);r.e_to.copy_from_slice(&[1,2,3,3]);r.e_km.fill(0.1);
        r.exits.copy_from_slice(&[0,3]);r.cost.fill(1.);assert!(r.solve());assert_eq!(r.n_ord,[4]);
    }
    impl Skim {
        fn dq_order_check(&self)->(Vec<u16>,Vec<u16>) {
            match (&self.dq,&self.order) {
                (Ord::U16(a),Ord::U16(b))=>(a[..4].to_vec(),b[..4].to_vec()),
                _=>panic!("expected u16"),
            }
        }
    }
}
