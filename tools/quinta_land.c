/* Quinta: the imaginary land of the Aron Stadler page. Raises a relief from a few written-down
   landforms (range, island, crater, twin peaks...), lets water carve it (stream power erosion, coarse to fine),
   then lays the interference of the thirteen strings into the low ground as standing waves.
   Called by tools/quinta_land.py:  quinta_land <strings.txt> <grain.f32> <out.f32> <flow.i32> <area.f32>  */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define N 1536
typedef float F;
static unsigned hs(int x,int y,int s){unsigned h=x*374761393u+y*668265263u+s*2246822519u;h=(h^(h>>13))*1274126177u;return h^(h>>16);}
static F vn(F x,F y,int s){int i=floorf(x),j=floorf(y);F a=x-i,b=y-j;a=a*a*a*(a*(a*6-15)+10);b=b*b*b*(b*(b*6-15)+10);
#define G(I,J,X,Y) ({unsigned h=hs(I,J,s)&1023;F t=h*6.2831853f/1024;cosf(t)*(X)+sinf(t)*(Y);})
  F p=a,q=b,u=x-i,v=y-j;
  F n00=G(i,j,u,v),n10=G(i+1,j,u-1,v),n01=G(i,j+1,u,v-1),n11=G(i+1,j+1,u-1,v-1);
  return 1.5f*((n00*(1-p)+n10*p)*(1-q)+(n01*(1-p)+n11*p)*q);}
static F fbm(F x,F y,int o,int s){F a=.5,r=0;for(int k=0;k<o;k++){r+=a*vn(x,y,s+k);x=x*2.03f+7.1f;y=y*2.03f+3.3f;a*=.5;}return r;}
static F ridged(F x,F y,int o,int s){F a=.5,r=0,w=1;for(int k=0;k<o;k++){F n=1-fabsf(vn(x,y,s+k))*1.6f;n=n<0?0:n*n;r+=a*n*w;w=n*1.3f;if(w>1)w=1;x=x*2.05f+5.1f;y=y*2.05f+9.7f;a*=.52;}return r;}
static F ss(F a,F b,F x){F t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t);}
static F ga(F u,F v,F cu,F cv,F r){F a=(u-cu)/r,b=(v-cv)/r;return expf(-a*a-b*b);}
static F seg(F u,F v,F a,F b,F c,F d){F x=c-a,y=d-b,t=((u-a)*x+(v-b)*y)/(x*x+y*y);t=t<0?0:t>1?1:t;return hypotf(u-a-t*x,v-b-t*y);}
/* the written-down land, 0..1; sea level 0 */
static F target(F u,F v){
  F wu=u+.035f*fbm(u*4,v*4,4,11), wv=v+.035f*fbm(u*4+9,v*4,4,31);
  F r=hypotf((wu-.53f)/.405f,(wv-.47f)/.365f), s0=1-r+.30f*fbm(wu*3.1f,wv*3.1f,2,57);
  F q=2.2f*fbm(u*6,v*6,3,63), s=s0+.30f*fbm(wu*8+q,wv*8-q,7,61)*(1-ss(.2f,.5f,s0));   // the coast: bays and skerries
  {F e=hypotf((u-.5f)/.5f,(v-.5f)/.5f);s-=1.2f*ss(.80f,1.0f,e);}
  s-=.42f*ga(wu,wv,.50f,.86f,.095f);                    // the gulf the river runs into
  s-=.25f*ga(wu,wv,.06f,.72f,.14f);
  F h=s<0? s*.55f : .022f+.085f*ss(0,.12f,s)*ss(-.2f,.7f,s0);            // shelf and low ground
  F d1=seg(wu,wv,.24f,.33f,.42f,.20f),d2=seg(wu,wv,.42f,.20f,.62f,.19f),d3=seg(wu,wv,.62f,.19f,.82f,.30f);
  F d=fminf(d1,fminf(d2,d3)), rg=ridged(wu*7,wv*7,6,71);
  F land=ss(.0f,.22f,s);
  h+=land*expf(-d*d/(.085f*.085f))*(.30f+.62f*rg);      // the range
  h+=.34f*ga(u,v,.425f,.185f,.045f)*land;               // Great Spirit: its highest summit
  h+=.30f*ga(wu,wv,.775f,.455f,.085f);                  // Mother: one broad, sheltering mountain
  h+=.10f*land*ss(.45f,.75f,ridged(wu*4+3,wv*4,4,91));  // hills between
  h+=.40f*ga(wu,wv,.205f,.805f,.026f)+.40f*ga(wu,wv,.262f,.832f,.026f)+.05f*ga(u,v,.233f,.818f,.07f); // You and Me
  h+=.42f*ga(wu,wv,.085f,.505f,.030f);                  // Mintra: alone, far out
  h+=.26f*expf(-powf(seg(wu,wv,.74f,.72f,.835f,.865f)/.022f,2)); // For Dear Life: a narrow headland
  h+=.26f*ga(wu,wv,.235f,.455f,.075f);                  // Earth God: the body of the crater
  return h;
}
static int cmpn;static F *Z;
typedef struct{F z;int i;}Q;static Q *hp;static int hn;
static void push(F z,int i){int k=hn++;while(k){int p=(k-1)/2;if(hp[p].z<=z)break;hp[k]=hp[p];k=p;}hp[k].z=z;hp[k].i=i;}
static Q pop(){Q r=hp[0],l=hp[--hn];int k=0;for(;;){int c=2*k+1;if(c>=hn)break;if(c+1<hn&&hp[c+1].z<hp[c].z)c++;if(hp[c].z>=l.z)break;hp[k]=hp[c];k=c;}hp[k]=l;return r;}
static int *rcv,*ord,RS;static F *A;static char *seen;
static void route(F*z,int n){ // priority flood: every cell gets a way to the sea, pits are filled by a hair
  memset(seen,0,n*n);hn=0;int m=0;
  for(int j=0;j<n;j++)for(int i=0;i<n;i++){int k=j*n+i;if(!i||!j||i==n-1||j==n-1||z[k]<=0){seen[k]=1;rcv[k]=k;push(z[k],k);}}
  while(hn){Q q=pop();int k=q.i,i=k%n,j=k/n;ord[m++]=k;
    for(int b=-1;b<2;b++)for(int a=-1;a<2;a++){int x=i+a,y=j+b;if(x<0||y<0||x>=n||y>=n)continue;int c=y*n+x;if(seen[c])continue;seen[c]=1;rcv[c]=k;if(z[c]<=q.z)z[c]=q.z+1e-6f;push(z[c],c);}}
  // steepest neighbour, where there is one lower
  for(int j=1;j<n-1;j++)for(int i=1;i<n-1;i++){int k=j*n+i;if(z[k]<=0||rcv[k]==k)continue;F best=0;for(int b=-1;b<2;b++)for(int a=-1;a<2;a++){int c=k+b*n+a;F s=(z[k]-z[c])/(a&&b?1.41421f:1);if(s<=0)continue;s*=.45f+.55f*((hs(i+a*7,j+b*13,RS)&1023)/1023.f);if(s>best){best=s;rcv[k]=c;}}}
  for(int k=0;k<n*n;k++)A[k]=1;
  for(int q=m-1;q>=0;q--){int k=ord[q];if(rcv[k]!=k)A[rcv[k]]+=A[k];}
}
static void erode(F*z,F*T,int n,int it,F K,F D){F dx=1.f/n,*t=malloc(n*n*4);
  for(int s=0;s<it;s++){RS=s*17+n;route(z,n);
    for(int q=0;q<n*n;q++){int k=ord[q],r=rcv[k];if(r==k)continue;
      int dg=abs(k%n-r%n)&&abs(k/n-r/n);F a=A[k]*dx*dx, f=K*powf(a,.47f)/(dx*(dg?1.414f:1));
      F U=T[k]>0?.07f*(T[k]*1.12f-z[k]):0;if(U<0)U=0;F zn=(z[k]+U+f*z[r])/(1+f);if(zn<z[k]+U)z[k]=zn; if(z[k]<z[r])z[k]=z[r]+1e-6f;}
    memcpy(t,z,n*n*4);
    for(int j=1;j<n-1;j++)for(int i=1;i<n-1;i++){int k=j*n+i;z[k]=t[k]+D*(t[k-1]+t[k+1]+t[k-n]+t[k+n]-4*t[k]);
      }
    // slopes steeper than rock can stand slip
    F lim=2.6f*dx;for(int j=1;j<n-1;j++)for(int i=1;i<n-1;i++){int k=j*n+i;int c[4]={k-1,k+1,k-n,k+n};for(int e=0;e<4;e++){F df=z[k]-z[c[e]];if(df>lim){F m=(df-lim)*.24f;z[k]-=m;z[c[e]]+=m;}}}
  }free(t);}
static F*up(F*z,int n){int m=n*2;F*o=malloc(m*m*4);for(int j=0;j<m;j++)for(int i=0;i<m;i++){F x=(i-.5f)/2,y=(j-.5f)/2;x=x<0?0:x>n-1.001f?n-1.001f:x;y=y<0?0:y>n-1.001f?n-1.001f:y;int a=x,b=y;F p=x-a,q=y-b;int k=b*n+a;o[j*m+i]=(z[k]*(1-p)+z[k+1]*p)*(1-q)+(z[k+n]*(1-p)+z[k+n+1]*p)*q;}free(z);return o;}
int main(int c,char**v){
  F su[64],sv[64],sk[64],sa[64];int ns=0;FILE*f=fopen(v[1],"r");while(fscanf(f,"%f %f %f %f",su+ns,sv+ns,sk+ns,sa+ns)==4)ns++;fclose(f);
  int M=N*N;hp=malloc(sizeof(Q)*M);rcv=malloc(M*4);ord=malloc(M*4);A=malloc(M*4);seen=malloc(M);
  F*T=malloc(M*4),*z=malloc((N/4)*(N/4)*4),*gr=malloc(M*4);f=fopen(v[2],"rb");if(fread(gr,4,M,f)!=(size_t)M)return 1;fclose(f);
  int lv[3]={N/4,N/2,N},it[3]={170,50,16};F K[3]={.0150f,.0135f,.0125f},D[3]={.03f,.03f,.02f};
  for(int l=0;l<3;l++){int n=lv[l];
    for(int j=0;j<n;j++)for(int i=0;i<n;i++)T[j*n+i]=target((i+.5f)/n,(j+.5f)/n);
    if(!l)for(int k=0;k<n*n;k++)z[k]=T[k]*(T[k]>0?.8f:1);
    else{z=up(z,n/2);for(int j=0;j<n;j++)for(int i=0;i<n;i++){int k=j*n+i;if(z[k]>0)z[k]+=(.0035f/l)*fbm(i*.11f,j*.11f,3,131+l)*ss(0,.05,z[k])*(1+6*z[k]);}}
    erode(z,T,n,it[l],K[l],D[l]);fprintf(stderr,"level %d done\n",n);}
  // the features water would have filled: carved afterwards
  route(z,N);F mx=0;for(int k=0;k<M;k++)if(z[k]>mx)mx=z[k];fprintf(stderr,"max %f\n",mx);
  F*o=malloc(M*4);
  for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int k=j*N+i;F u=(i+.5f)/N,w=(j+.5f)/N,h=z[k];
    F sl=hypotf(z[k+1]-z[k-1],z[k+N]-z[k-N])*N*.5f;
    F flat=1-ss(.10f,.55f,sl);
    // interference of the strings, as standing waves in the ground
    F s=0;for(int q=0;q<ns;q++){F d=hypotf(u-su[q],w-sv[q]);s+=sa[q]*cosf(6.2831853f*d*sk[q])*expf(-d/.13f)*ss(.0f,.012f,d);}
    F low=h>0?ss(0,.012f,h)*(1-ss(.12f,.30f,h)):1;
    F wet=A[k]>900?0:1;
    if(h>0)h+=s*.0165f*flat*low*wet+gr[k]*flat*.0050f*ss(0,.02f,h)*wet;
    // Earth God: a crater
    F d=hypotf(u-.235f,w-.455f)+.004f*fbm(u*22,w*22,3,201),R=.036f;
    if(d<R*1.8f){F rim=.045f*expf(-powf((d-R)/(R*.28f),2));F bowl=d<R?-(1-powf(d/R,2.4f))*.27f:0;h+=rim+bowl*(1+.10f*cosf(d/R*18));if(h<.012f)h=.012f;}
    // Seelengrund: the ground sinks in rings below the level of the sea
    d=hypotf(u-.400f,w-.545f);d+=.003f*fbm(u*18,w*18,3,221);R=.050f;
    if(d<R*1.3f){F t=1-d/R;if(t>0){F g=ss(0,1,t);h=h*(1-g)+g*(-.34f)+.013f*cosf(t*31.4f)*ss(0,.15f,t);}}
    // Healing Fountain: a round pool
    d=hypotf(u-.655f,w-.565f)+.0035f*fbm(u*26,w*26,3,241);if(d<.030f){F g=1-ss(.012f,.030f,d);h=h*(1-g)+g*.055f;}
    o[k]=h;}
  for(int i=0;i<N;i++){o[i]=o[N+i];o[(N-1)*N+i]=o[(N-2)*N+i];}for(int j=0;j<N;j++){o[j*N]=o[j*N+1];o[j*N+N-1]=o[j*N+N-2];}
  f=fopen(v[3],"wb");fwrite(o,4,M,f);fclose(f);f=fopen(v[4],"wb");fwrite(rcv,4,M,f);fclose(f);f=fopen(v[5],"wb");fwrite(A,4,M,f);fclose(f);
}
