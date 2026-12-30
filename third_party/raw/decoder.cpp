// LibRaw integration for Guangyu, CDDL 1.0. Each instance serves one image.
#include "libraw/libraw.h"
#include <algorithm>
#include <cstdint>
#include <memory>
#include <cmath>

namespace {
std::unique_ptr<LibRaw> raw;
uint32_t info[5];
}

extern "C" const uint32_t* result() { return info; }

extern "C" int decode(void* input, unsigned size, bool preview, unsigned edge) {
  try {
    raw.reset(new LibRaw);
    auto& data = raw->imgdata;
    auto& options = data.params;
    options.use_camera_wb = 1;
    options.output_color = 1; // sRGB
    options.output_bps = 8;
    int error = raw->open_buffer(input, size);
    if (error) return error;
    int w, h, channels, bits;
    raw->get_mem_image_format(&w,&h,&channels,&bits);
    if (w<=0 || h<=0) return LIBRAW_DATA_ERROR;
    info[2] = w;
    info[3] = h;
    options.half_size = preview && std::max(w,h)>2360;
    if ((error = raw->unpack())) return error;
    raw->recycle_datastream();
    std::free(input);
    if ((error = raw->dcraw_process())) return error;
    const int flip = data.sizes.flip;
    data.sizes.flip = 0;
    raw->get_mem_image_format(&w,&h,&channels,&bits);
    if (!data.image || w<=0 || h<=0 || (channels!=3 && channels!=1) || bits!=8 ||
        w!=data.sizes.width || h!=data.sizes.height || size_t(w)*h>SIZE_MAX/8)
      return LIBRAW_DATA_ERROR;

    // The 16-bit working store has four channels (8 bytes per pixel).
    // Pack forwards into the first 3 bytes/pixel, then rotate into the upper
    // half. This avoids allocating two more camera-sized buffers in Wasm.
    auto* pixels = reinterpret_cast<uint8_t*>(data.image);
    if ((error = raw->copy_mem_image(pixels,w*channels,0))) return error;
    auto* rgba = pixels+size_t(w)*h*4;
    const int width = (flip & 4) ? h : w, height = (flip & 4) ? w : h;
    if (preview) edge=2560;
    const double scale = edge ? std::min(1.,double(edge)/std::max(w,h)) : 1.;
    const int ow = std::max(1,int(std::floor(width*scale)));
    const int oh = std::max(1,int(std::floor(height*scale)));
    info[0] = ow;
    info[1] = oh;
    if (!options.half_size) { info[2]=width; info[3]=height; }
    info[4] = uintptr_t(rgba);
    auto sample = [&](int col, int row) {
      int u = (flip & 4) ? row : col, v = (flip & 4) ? col : row;
      if (flip & 1) u = w-1-u;
      if (flip & 2) v = h-1-v;
      return pixels+(size_t(v)*w+u)*channels;
    };
    for (int y=0;y<oh;y++) {
      for (int x=0;x<ow;x++) {
        if (scale==1.) {
          const auto* src = sample(x,y);
          *rgba++=src[0];
          *rgba++=src[channels==3 ? 1 : 0];
          *rgba++=src[channels-1];
        } else {
          // Integrate each destination pixel footprint in the oriented image.
          const double x0=x*double(width)/ow, x1=(x+1)*double(width)/ow;
          const double y0=y*double(height)/oh, y1=(y+1)*double(height)/oh;
          double avg[3]={};
          for (int j=int(y0);j<y1;j++) for (int i=int(x0);i<x1;i++) {
            const double a=(std::min(i+1.,x1)-std::max(double(i),x0))*
                           (std::min(j+1.,y1)-std::max(double(j),y0));
            const auto* src=sample(i,j);
            for (int c=0;c<3;c++) avg[c]+=a*src[channels==1 ? 0 : c];
          }
          for (double v:avg) *rgba++=uint8_t(v/((x1-x0)*(y1-y0))+.5);
        }
        *rgba++=255;
      }
    }
    return 0;
  } catch (const std::bad_alloc&) { return LIBRAW_UNSUFFICIENT_MEMORY; }
  catch (...) { return LIBRAW_DATA_ERROR; }
}
