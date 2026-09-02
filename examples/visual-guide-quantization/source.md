# A Visual Guide to Quantization

As their name suggests, Large Language Models (LLMs) are often too large to run on consumer hardware. These models may exceed billions of parameters and generally need GPUs with large amounts of VRAM to speed up inference.

As such, more and more research has been focused on making these models smaller through improved training, adapters, etc. One major technique in this field is called *quantization*.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NjRkODk4YWI5M2EyZTliNWU1NzM1NzVmZWZkNmQzZWVfYWQ4YTZlZjk4MDZkMWVmOWIzOGJkZTkwZGU4NmU3NTlfSUQ6NzY2NTczNDQ3MDUwNjc0NDc2NF8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

In this post, I will introduce the field of quantization in the context of language modeling and explore concepts one by one to develop an intuition about the field. We will explore various methodologies, use cases, and the principles behind quantization.

As a visual guide, expect many visualizations to develop an intuition about quantization!

## Part 1: **The "Problem" with LLMs**

LLMs get their name due to the number of parameters they contain. Nowadays, these models typically have billions of parameters (mostly *weights* ) which can be quite expensive to store.

During inference, activations are created as a product of the input and the weights, which similarly can be quite large.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MTk2NWYyOTkwYzNkM2NlNjhmMDNlMTkxNzc1OWYzNTVfZjZiZDA5ZDFkZDgyZDM1MjQzYWQ0OWVlMzk0MTc2MDlfSUQ6NzY2NTczNDQ3MDQwMTg1NDQxNl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

As a result, we would like to represent billions of values as efficiently as possible, minimizing the amount of space we need to store a given value.

Let's start from the beginning and explore how numerical values are represented in the first place before optimizing them.

### How to Represent Numerical Values

A given value is often represented as a floating point number (or *floats* in computer science): a positive or negative number with a decimal point.

These values are represented by " *bits* ", or binary digits. The [IEEE-754](https://en.wikipedia.org/wiki/IEEE_754) standard describes how bits can represent one of three functions to represent the value: the *sign* , *exponent* , or *fraction (* or mantissa *)*.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YTliOGRhZTllMjU3MTQ2NDljNGQzZDg2Yjg1ZTIxNTdfYzVhYzMyNTIwYjliZTBjNTZhOTljYTliZmY3NWE0OWFfSUQ6NzY2NTczNDQ3NTMyOTk2NTAyOF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Together, these three aspects can be used to calculate a value given a certain set of bit values:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NTcwMjllMmE3NDNjODljOTA3ZmZkMjZhMzg0NjI1MzdfYTAyOTcxNDhmYjViY2NjMzE1NzdiMGVmY2IxMTEyOWFfSUQ6NzY2NTczNDQ3NjAwOTM3NjcyN18xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

The more bits we use to represent a value, the more precise it generally is:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NTU1YmNmYTQxM2FiZWIxYzJhNmU2YWZlN2NhZGVlZmZfMDNkODhiOWJhYmZiZGJkZDMyZTNlNjFjMDdhNGYyMGJfSUQ6NzY2NTczNDQ3MzczNzczNTE0NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

### Memory Constraints

The more bits we have available, the larger the range of values that can be represented.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDVmZTViYjY3MTlmMTc3ZmM5ZDI2ZTlmMmUwZDAxOTNfODU5ZDEyOTcyZmZjOTRkM2JmZTY2ZGE1ODk3NjJlZmZfSUQ6NzY2NTczNDQ3NDE3MjM1MzQ5OF8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

The interval of representable numbers a given representation can take is called the *dynamic range* whereas the distance between two neighboring values is called *precision*.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MDcxNmJjYjkxOTE5NTlkOWI5OWQ1MzU0ZjRhMDRlZThfMjg4NTY0MGZjYzY0MjY3YTQ0MTJjN2EwNGZjNjdjMzZfSUQ6NzY2NTczNDQ3MzYxODgyMDA4NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

A nifty feature of these bits is that we can calculate how much memory your device needs to store a given value. Since there are 8 bits in a byte of memory, we can create a basic formula for most forms of floating point representation.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MTdiMzA1ZGFhYWE4OWE5Mjc4ZTk3OWM3Mzk4NGMxNDFfMDAyMTc2NmZhNDA4NWM2Y2U0Y2NlZjIzNTc2ODlmOTNfSUQ6NzY2NTczNDQ3NjM1NzU2OTUyM18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
**NOTE** : In practice, more things relate to the amount of (V)RAM you need during inference, like the context size and architecture.

Now let's assume that we have a model with 70 billion parameters. Most models are natively represented with float 32-bit (often called *full-precision* ), which would require **280GB** of memory just to load the model.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YjkwNzc3YzdiNGY2OTlhYTZhNjdkMmVhNjFjNjcwMWVfMTVhYThmNjIwYzViYjY1YTIxOTI0YjE5NGRmZDdmMzdfSUQ6NzY2NTczNDQ3MDcwMzcxMzIyN18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

As such, it is very compelling to minimize the number of bits to represent the parameters of your model (as well as during training!). However, as the precision decreases the accuracy of the models generally does as well.

We want to reduce the number of bits representing values while maintaining accuracy… This is where *quantization* comes in!

## Part 2: **Introduction to Quantization**

Quantization aims to reduce the precision of a model's parameter from higher bit-widths (like 32-bit floating point) to lower bit-widths (like 8-bit integers).

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDg2ZTc2MmJhOTA1ZDVkNGMzYTIyZmQ3Mzg4YjRkYWZfODdmMzY5NjA5NTNhZjFkNWQ0YzdmN2E5NGFlMDJlOTZfSUQ6NzY2NTczNDQ3MzMwNDE5ODA4NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

There is often some loss of precision (granularity) when reducing the number of bits to represent the original parameters.

To illustrate this effect, we can take any image and use only 8 colors to represent it:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZmJjZDQwNzFkNjZmM2FjMjNmYzJkMjU2MjA0NmE3NGRfNDI1NTgyMDg5MjI1YTMyZGI3MDg3MzRiMzZkNzNjMjRfSUQ6NzY2NTczNDQ3NDAxNzMyODA5OF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
Image adapted from the original by [Slava Sidorov](https://pixabay.com/users/slava_web-designer-39623293/?utm_source=link-attribution&utm_medium=referral&utm_campaign=image&utm_content=8668140).

Notice how the zoomed-in part seems more "grainy" than the original since we can use fewer colors to represent it.

The main goal of quantization is to reduce the number of bits (colors) needed to represent the original parameters while preserving the precision of the original parameters as best as possible.

### Common Data Types

First, let's look at common data types and the impact of using them rather than 32-bit (called *full-precision* or *FP32* ) representations.

#### FP16

Let's look at an example of going from 32-bit to 16-bit (called *half precision* or *FP16* ) floating point:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YjVmZjNkZDg0Zjk0OTJkZjY4NWE4ZTkzNjUzMWNlYTlfYjU0MjI4NmFlMjg4MGYyODU5NzMxNjhlNWQ2Njc3YWJfSUQ6NzY2NTczNDQ3Mzk4ODgwMzU1OF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Notice how the range of values FP16 can take is quite a bit smaller than FP32.

#### BF16

To get a similar range of values as the original FP32, *bfloat 16* was introduced as a type of "truncated FP32":

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZmZmNzU0YzgwNWEzMDQ1MDg2NTliZGJkMDZkMGNjZjNfMTlmZjAxM2Y4MmI5ZjMyNzI0ZGJmZGUzMDAzYWJiMzRfSUQ6NzY2NTczNDQ3MjQ5MDM4ODQ0OF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

BF16 uses the same amount of bits as FP16 but can take a wider range of values and is often used in deep learning applications.

#### INT8

When we reduce the number of bits even further, we approach the realm of *integer-based representations* rather than floating-point representations. To illustrate, going FP32 to INT8, which has only 8 bits, results in a fourth of the original number of bits:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MmM1ZDEzMDc5ZWM4MGE2NDExYTgyMDVhYjU4NTdkOTNfMWE5NGVmNzBkNjVlNmRiOWY5MGZmZTU4NTQ4ZDVmMWZfSUQ6NzY2NTczNDQ3NjIzNjA4MjE0OF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
Depending on the hardware, integer-based calculations might be faster than floating-point calculations but this isn't always the case. However, computations are generally faster when using fewer bits.

For each reduction in bits, a mapping is performed to "squeeze" the initial FP32 representations into lower bits.

In practice, we do not need to map the entire FP32 range  
$-3.4e38, 3.4e38$  
into INT8. We merely need to find a way to map the range of our data (the model's parameters) into IN8.

Common squeezing/mapping methods are *symmetric* and *asymmetric* quantization and are forms of *linear mapping*.

Let's explore these methods to quantize from FP32 to INT8.

### Symmetric Quantization

In symmetric quantization, the range of the original floating-point values is mapped to a symmetric range around zero in the quantized space. In the previous examples, notice how the ranges before and after quantization remain centered around zero.

This means that the quantized value for zero in the floating-point space is exactly zero in the quantized space.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NGE3ZTM2MjJmYTY3OTA3NGE0NmQyYjZmMzE4Nzk1YWJfYWNlYjkxNzM5Y2RjYTY0MzQ2NGM3ODVhNWU0ZmU2ZjRfSUQ6NzY2NTczNDQ3NTkyMTU3NDg4MF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

A nice example of a form of symmetric quantization is called absolute maximum ( *absmax* ) quantization.

Given a list of values, we take the *highest* absolute value ( **α** ) as the range to perform the linear mapping.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NWU3YWJhNzdmZGY2MjRlZGI4ZjE1MGU2NmIxZTBkYmFfYTZmNDMyMjJkZDZiOWUzZmE4MzVlMGI5ZjkzMzFlMjJfSUQ6NzY2NTczNDQ3MzYzNTU2NDQ3Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
Note the  
$-127, 127$  
range of values represents the restricted range. The unrestricted range is  
$-128, 127$  
and depends on the quantization method.

Since it is a linear mapping centered around zero, the formula is straightforward.

We first calculate a scale factor ( \_ **s**\_ ) using:

- \_ **b**\_ is the number of bytes that we want to quantize to (8),
- **α** \_ \*\*\*\* *is the \_highest* absolute value,

Then, we use the ***s*** to quantize the input ***x*** :

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=Y2E1NDNmYzg4NTZhMzViNzA2ODhhM2UwMGQ4NGE4MjZfZmZhYzQ3NGUxOGI3NDRhOWUxNDE5NGIzNmZlNjk5N2VfSUQ6NzY2NTczNDQ3NjczMDg5NTMyMV8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Filling in the values would then give us the following:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZGY4NzFjOWZkNTRkZGNmYTgyY2I3MjM4YWQwZDEyYTJfMTRiYmVjZmFhOGMyNTdjN2ZhNTQzNGIwNjVlMjMyMmJfSUQ6NzY2NTczNDQ3NjIzNTkzNDY5Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

To retrieve the original FP32 values, we can use the previously calculated *scaling factor* ( \_ **s** *) to \_dequantize* the quantized values.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=OTBiNTA4ZmNkOTczNzYyYzQzNTliMTYzYWIzNTZhMjdfOWQ1NTcyY2NlZDU0NDFlY2Q3ZmFmMGEzODYxZDdmM2RfSUQ6NzY2NTczNDQ3NTUwMTg5ODY5MF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Applying the quantization and then dequantization process to retrieve the original looks as follows:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YjEzYzVlM2RjMGUxMzRhZGFlMzhjYjVhODcyYTI2MjRfMzdjMjJiZGYxMjk1ZTBmMzg3ZTIxNjc1ZTZkOGM2ZTVfSUQ6NzY2NTczNDQ3NjY5NzIyNjE5M18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

You can see certain values, such as **3.08** and **3.02** being assigned to the INT8, namely **36**. When you dequantize the values to return to FP32, they lose some precision and are not distinguishable anymore.

This is often referred to as the *quantization error* which we can calculate by finding the difference between the original and dequantized values.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NWQ1ZjJiMGNhZTRlODk4ZmFkYzExODNjZWY1ODQ0MzVfZDgwNmY4MmU0MjEwNjRkOTQ4NDgwNTdmZDg2NWQ5YWVfSUQ6NzY2NTczNDQ3NjE5ODMxNzAxN18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Generally, the lower the number of bits, the more quantization error we tend to have.

### Asymmetric Quantization

Asymmetric quantization, in contrast, is not symmetric around zero. Instead, it maps the minimum ( **β** ) and maximum ( **α** ) values from the float range to the minimum and maximum values of the quantized range.

The method we are going to explore is called *zero-point quantization*.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZDRjODFhYjA4ZGNkMTNkYjQ2NDkyMmE3MDQxNTIwZGVfOTA1YWUzNmM1MDlkZDdlMjc3NWRjMzgyZmQwMzhlOTJfSUQ6NzY2NTczNDQ3NTkyOTY4NDkyMF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Notice how the 0 has shifted positions? That's why it's called *asymmetric quantization*. The min/max values have different distances to 0 in the range  
$-7.59, 10.8$  
.

Due to its shifted position, we have to calculate the zero-point for the INT8 range to perform the linear mapping. As before, we also have to calculate a *scale factor* ( \_ **s**\_ ) but use the difference of INT8's range instead  
$-128, 127$

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=OTdkNDJlOTcxOGI1ZGU0N2RlNDIwZTk2YjVlYzA5ZDZfMjlmZGUzM2M2OTA4NjQ3M2RiNTBlM2JlNDI2M2EwNDVfSUQ6NzY2NTczNDQ3NTI2NzI0NzA3Nl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Notice how this is a bit more involved due to the need to calculate the *zeropoint* ( \_ **z**\_ ) in the INT8 range to shift the weights.

As before, let's fill in the formula:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MjdhNWM5OTY1NjIyODljMjg0YTllOTVjZjk2MWMxMTJfZDdhOTMxYTUxYTk3ZTI3YjgwYTQwYmMwOWViMWE2NmFfSUQ6NzY2NTczNDQ3MjIyMjExNjgxMl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

To dequantize the quantized from INT8 back to FP32, we will need to use the previously calculated *scale factor* ( \_ **s** *) and \_zeropoint* ( \_ **z**\_ ).

Other than that, dequantization is straightforward:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZjNjYjE2ODFkNjJkYzk2NWFjYTEyNDkxY2EyZWU4Y2NfNjI1ZWI1ZjdkZjBhODZlOTJmMDg3Y2QyM2VkZTA5MDdfSUQ6NzY2NTczNDQ3NTExNjI1MjEzMl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

When we put symmetric and asymmetric quantization side-by-side, we can quickly see the difference between methods:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZWNhMGI0ZTQyMDk1ZmM2NDMwYzZmY2RkNzFjYzI4M2FfMjA5MmY2NzlkMWFhNjVlYzg2OTc0YTY3YmFlNmRmNGVfSUQ6NzY2NTczNDQ3NjAwOTQ0MjI2M18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Note the zero-centered nature of symmetric quantization versus the offset of asymmetric quantization.

### Range Mapping and Clipping

In our previous examples, we explored how the range of values in a given vector could be mapped to a lower-bit representation. Although this allows for the full range of vector values to be mapped, it comes with a major downside, namely *outliers*.

Imagine that you have a vector with the following values:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=Y2RkNWRhMDE2OTYzOWNiZjAxZmYyYzQ3ZGQ5ZGViYjRfMDMyZGVlMjRjNDA0Njk2NGQ2NDcxMDlmNGRiZWZiOWJfSUQ6NzY2NTczNDQ3NTMyOTk4MTQxMl8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

Note how one value is much larger than all others and could be considered an outlier. If we were to map the full range of this vector, all small values would get mapped to the same lower-bit representation and lose their differentiating factor:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MzJjMDlmZmE2OTNhZjljN2QxYTE5YjA3YjJmNzZlMGRfYWU3OWMyZGI2MThmNTUzYzc5NDZjODIzZGM5NTNkZDJfSUQ6NzY2NTczNDQ3MDc4MzQ3MDU3MF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
This is the absmax method we used earlier. Note that the same behavior happens with asymmetric quantization if we do not apply clipping.

Instead, we can choose to *clip* certain values. Clipping involves setting a different dynamic range of the original values such that all outliers get the same value.

In the example below, if we were to manually set the dynamic range to  
$-5, 5$  
all values outside that will either be mapped to -127 or to 127 regardless of their value:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZDk2NGZkMWIzNmJlNDFlZjZjMGJhMTYzMGExYTlhY2FfNmQ0N2M0NzAzMDA3NTZhNzA2YTc1YmIxNDJlMjk1ZWRfSUQ6NzY2NTczNDQ3MzIyODY4NDI0MF8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

The major advantage is that the quantization error of the *non-outliers* is reduced significantly. However, the quantization error of *outliers* increases.

### Calibration

In the example, I showed a naive method of choosing an arbitrary range of  
$-5, 5$  
. The process of selecting this range is known as *calibration* which aims to find a range that includes as many values as possible while minimizing the quantization error.

Performing this calibration step is not equal for all types of parameters.

#### **Weights** (and Biases)

We can view the weights and biases of an LLM as *static* values since they are known before running the model. For instance, the [\~20GB file of Llama 3](https://huggingface.co/meta-llama/Meta-Llama-3-8B/tree/main) consists mostly of its weight and biases.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NWMzYjViMDVlMzA5NWIwNzc3YTYyMWYyZjcyOTQ5ZTRfNzZlOGMxNmJhODJjODdjMWUyYjEyOWQzMWE2MThlYjNfSUQ6NzY2NTczNDQ3MDQzOTU3MDQwN18xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Since there are significantly fewer biases (millions) than weights (billions), the biases are often kept in higher precision (such as INT16), and the main effort of quantization is put towards the weights.

For weights, which are static and known, calibration techniques for choosing the range include:

- Manually chosing a *percentile* of the input range
- Optimize the *mean squared error* (MSE) between the original and quantized weights.
- Minimizing *entropy* (KL-divergence) between the original and quantized values

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YzJhZDU1ZGRmNjU4NzI3MmVmZGNjOTU0NzJmMjJlZjZfMjNmMTEzMDcyMzlmYTdjMjdjZTlkMThjYTZlYjdlMDJfSUQ6NzY2NTczNDQ3NzkyNjIyMjgyMF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Choosing a percentile, for instance, would lead to similar clipping behavior as we have seen before.

#### **Activations**

The input that is continuously updated throughout the LLM is typically referred to as " *activations* ".

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZTRhMTYwODYwOTIzM2MxOTQzOWU3YTc2NzcwNTI2OWNfNzY1YTY0NGQzNzJiNWE3NGQ4OTUwM2ZiNDdjYjRlMWRfSUQ6NzY2NTczNDQ3MzcyNzY1ODk0Nl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
Note that these values are called activations since they often go through some activation function, like sigmoid or relu.

Unlike weights, activations vary with each input data fed into the model during inference, making it challenging to quantize them accurately.

Since these values are updated after each hidden layer, we only know what they will be during inference as the input data passes through the model.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ODE4ODFkYTc3MTZjMTllNDUxY2I1YTg5YWNkYTE2NDBfOTVmZTU0M2RkZTc0YWNiZjVlZjUwYWIyY2ZhZWZhY2FfSUQ6NzY2NTczNDQ3NTI2NzIzMDY5Ml8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

Broadly, there are two methods for calibrating the quantization method of the weights and activations:

- Post-Training Quantization (PTQ)

  - Quantization ***after*** training
- Quantization Aware Training (QAT)

  - Quantization ***during*** training/fine-tuning

## Part 3: **Post-Training Quantization**

One of the most popular quantization techniques is post-training quantization (PTQ). It involves quantizing a model's parameters (both weights and activations) **after** training the model.

Quantization of the *weights* is performed using either symmetric or asymmetric quantization.

Quantization of the *activations* , however, requires inference of the model to get their potential distribution since we do not know their range.

There are two forms of quantization of the activations:

- *Dynamic* Quantization
- *Static* Quantization

### Dynamic Quantization

After data passes a hidden layer, its activations are collected:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDEzYWZiM2ZjNWNmZTRiNGYyZjZhNmQ2YzhhYTY0MTJfYjFmMzhhNTVhMTY3YTUzZjkyZDUwMmQ4YzkyY2VjMTVfSUQ6NzY2NTczNDQ3NzkwOTQ5NDcyMF8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

This distribution of activations is then used to calculate the *zeropoint* ( \_ **z** *) and \_scale factor* ( **s** ) values needed to quantize the output:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=M2I0OTYwZWU0NTBiNzFjMjNmMzM1MWY2YTkyZTZhNmJfZjI2YjRiMmQxODY4ZWIzMDQ1Zjc2MTNhYzVjZTUzYmZfSUQ6NzY2NTczNDQ3MzMwNDE2NTMxNl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

The process is repeated each time data passes through a new layer. Therefore, each layer has its own separate ***z*** and ***s*** values and therefore different quantization schemes.

### Static Quantization

In contrast to dynamic quantization, static quantization does not calculate the *zeropoint* ( \_ **z** *) and scale factor ( \_* ***s*** ) during inference but beforehand.

To find those values, a **calibration dataset** is used and given to the model to collect these potential distributions.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ODBkMmRhNDY1ZTU1YjUzOTQ3NDdlZGMzOWQ4NmQ0NTVfNDY5MTczNzhlYThlMDdiN2I0YWVkOGJmNjFjNWY4M2JfSUQ6NzY2NTczNDQ3NzY0OTMzMzE4NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

After these values have been collected, we can calculate the necessary ***s*** and ***z*** values to perform quantization during inference.

When you are performing actual inference, the ***s*** and ***z*** values are not recalculated but are used globally over all activations to quantize them.

In general, dynamic quantization tends to be a bit more accurate since it only attempts to calculate the ***s*** and ***z*** values per hidden layer. However, it might increase compute time as these values need to be calculated.

In contrast, static quantization is less accurate but is faster as it already knows the ***s*** and ***z*** values used for quantization.

### The Realm of 4-bit Quantization

Going below 8-bit quantization has proved to be a difficult task as the quantization error increases with each loss of bit. Fortunately, there are several smart ways to reduce the bits to 6, 4, and even 2-bits (although going lower than 4-bits using these methods is typically not advised).

We will explore two methods that are commonly shared on HuggingFace:

- *GPTQ* (full model on GPU)
- *GGUF* (potentially offload layers on the CPU)

#### GPTQ

GPTQ is arguably one of the most well-known methods used in practice for quantization to 4-bits.[1](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization#footnote-1-145531349)

It uses asymmetric quantization and does so layer by layer such that each layer is processed independently before continuing to the next:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YjY0NmY0YjRkMzZhMDNjNzQ4OTUxN2I4ODg5YWQ2YjdfMDQxNWYzY2JmZDkzZWExYzBhNWI0Njc0YWM3YjUxNWZfSUQ6NzY2NTczNDQ3NTI2NzMxMjYxMl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

During this layer-wise quantization process, it first converts the layer's weights into the inverse- **Hessian**. It is a second-order derivative of the model's loss function and tells us how sensitive the model's output is to changes in each weight.

Simplified, it essentially demonstrates the ( *inverse* ) **importance of each weight** in a layer.

Weights associated with smaller values in the Hessian matrix are more crucial because small changes in these weights can lead to significant changes in the model's performance.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=N2E1MjAyMzE2ZmUxZTg1NTJjNDNhOGQyODFjYTg5YzdfZDNkOGJmOGRkZjhkNTU1YjYxYzJlYzQ1ZmIwOGJhOTVfSUQ6NzY2NTczNDQ3MzcyNzY0MjU2Ml8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

  
In the inverse-Hessian, lower values indicate more "important" weights.

Next, we quantize and then dequantize the weight of the first row in our weight matrix:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MjQ0NDIyZTE3ODExNmFmNmVmNGJlNjcxNzIyMGU0YmVfZTZlOWIyZjRmZWQwNTk0NmZmYjM4ZGY4YmNkOGZlNjJfSUQ6NzY2NTczNDQ3MzAxOTAxODIwMl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

This process allows us to calculate the **quantization error (** \_ **q** ***)*** *which we can weigh using the inverse-Hessian ( \_* ***h_1*** *)* that we calculated beforehand.

Essentially, we are creating a weighted-quantization error based on the importance of the weight:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MjdmOTFiMmRjN2NiMzQ4ZDY3MTVhYjE5NmZlYjk2NjdfNjNhMjM1ZmE5OGQ0Zjk2OTg4MGJhN2I1ZThmOWUzZGFfSUQ6NzY2NTczNDQ3MTcxNDYwNjA0MV8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Next, we redistribute this weighted quantization error over the other weights in the row. This allows for maintaining the overall function and output of the network.

For example, if we were to do this for the second weight, namely .3 ( \_ **x_2** *), we would add the quantization error ( \_* ***q*** ) multiplied by the inverse-Hessian of the second weight ( \_ **h**\_ **\_2** )

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MTNkNjk3MGUwOGNiMjY5ZWE1NTE3ZGM3Yjk5ZGVhMDhfMDdkN2Q0OTQyMmE3NDFkMmUwNDhjZDlkMDY3YWMzMjVfSUQ6NzY2NTczNDQ3MzkyOTIxNDkzMl8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

We can do the same process over the third weight in the given row:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MGNlZWUyZDJhNGEzOTRhMTM1YjdjYTkwZDhhOGQ0OWVfNzA3YTdmMzI2YWNhMmFiMzg5MjJiMjNjNjQ0OGJhMGFfSUQ6NzY2NTczNDQ3NTA5NDk1MjkxOV8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

We iterate over this process of redistributing the weighted quantization error until all values are quantized.

This works so well because weights are typically related to one another. So when one weight has a quantization error, related weights are updated accordingly (through the inverse-Hessian).

> **NOTE** : [The authors](https://arxiv.org/pdf/2210.17323) used several tricks to speed up computation and improve performance, such as adding a dampening factor to the Hessian, "lazy batching", and precomputing information using the Cholesky method. I would highly advise checking out [this YouTube video](https://www.youtube.com/watch?v=mii-xFaPCrA) on the subject.

> **TIP** : Check out [EXL2](https://github.com/turboderp/exllamav2) if you want a quantization method aimed at performance optimizations and improving inference speed.

#### GGUF

While GPTQ is a great quantization method to run your full LLM on a GPU, you might not always have that capacity. Instead, we can use GGUF to offload any layer of the LLM to the CPU. [2](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization#footnote-2-145531349)

This allows you to use both the CPU and GPU when you do not have enough VRAM.

The quantization method GGUF is updated frequently and might depend on the level of bit quantization. However, the general principle is as follows.

First, the weights of a given layer are split into "super" blocks each containing a set of "sub" blocks. From these blocks, we extract the scale factor ( \_ **s** *) and alpha ( \_* ***α*** ):

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ODgzM2YwZTA1NTdkNmM4ZGY4YjgxMzViZDA5ZWE3NTlfZGZlZjE4MGM2YTMzM2E0NjIyN2VlMDYzNjMzYjhiOWJfSUQ6NzY2NTczNDQ3MzE0MDU1NDY5NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

To quantize a given "sub" block, we can use the *absmax* quantization we used before. Remember that it multiplies a given weight by the scale factor **(** \_ **s**\_ **)** :

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MThmNzU4NjVhZmMxOTdjODc2YTI5MDRjNjk4OTI0ZjVfYjkxMjBkYjJmYjAwYWFmYTM4ZGQ5OWM3ZDY2MDE3NzJfSUQ6NzY2NTczNDQ3NzUyNzc2MzkxOV8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

The scale factor is calculated using the information from the "sub" block but is quantized using the information from the "super" block which has its own scale factor:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YWYyNzM3NTdiMjEzMjQ4Yjk2YmI3OWRiZGMwOWYwNzRfOWNhZWU4YTQ1ZmNjODFmMDUwZDZhOWE4MzgwZTExNTFfSUQ6NzY2NTczNDQ3NzQzNTQ1NjQ4Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

This block-wise quantization uses the scale factor ( **s_super** ) from the "super" block to quantize the scale factor ( **s_sub** ) from the "sub" block.

The quantization level of each scale factor might differ with the "super" block generally having a higher precision than the scale factor of the "sub" block.

To illustrate, let's explore a couple of quantization levels (2-bit, 4-bit, and 6-bit):

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDA2OWRjZWU0YmZjY2ZlM2ZiNzRmYjllMWI2Zjk2OGFfZmY3NWZjYWY0MTVlZGQzNTIzODczZGI2Mjk3YmNkOWZfSUQ6NzY2NTczNDQ3MzYxODYyMzQ3Nl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
**NOTE** : Depending on the quantization type, an additional minimum value ( \_ **m** *) is needed to adjust the zero-point. These are quantized the same as the scale factor ( \_* ***s*** ).

Check out [the original pull request](https://github.com/ggerganov/llama.cpp/pull/1684) for an overview of all quantization levels. Also, see [this pull request](https://github.com/ggerganov/llama.cpp/pull/4861) for more information on quantization using importance matrices.

## Part 4: **Quantization Aware Training**

In Part 3, we saw how we could quantize a model ***after*** training. A downside to this approach is that this quantization does not consider the actual training process.

This is where Quantization Aware Training (QAT) comes in. Instead of quantizing a model ***after*** it was trained with post-training quantization (PTQ), QAT aims to learn the quantization procedure ***during*** training.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ODk0M2VmOTczYjg0YjkzNGRlNDk1ZGM0YTk4MjYzNGFfNWYzNWI0MWMyMTczMWE4YWYwNTA5NGQyOWRjNDgxOTlfSUQ6NzY2NTczNDQ3NzQzNTYwMzkzOF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

QAT tends to be more accurate than PTQ since the quantization was already considered during training. It works as follows:

During training, so-called " *fake* " quants are introduced. This is the process of first quantizing the weights to, for example, INT4 and then dequantizing back to FP32:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDU4NDBmNjQ1MDI2ZTNlMTdiODg0ODE1ZDA1YmFkNjRfNzg5OGFjYzIyYjFjNWMxM2FhYzAxZjAyOWE5ZGVmN2FfSUQ6NzY2NTczNDQ3ODExOTMwODIzNl8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

This process allows the model to consider the quantization process during training, the calculation of loss, and weight updates.

QAT attempts to explore the loss landscape for " *wide* " minima to minimize the quantization errors as " *narrow* " minima tend to result in larger quantization errors.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZWViMGNjZGQ5MTRjNmYwODc2OTQ5NTRjZDAwYmE4YTNfMTExOTc0MjJmYTEwMDkyYjhhZjgxOTI4NDIzOTdiOGRfSUQ6NzY2NTczNDQ3NzQzODc4MjM5NF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

For example, imagine if we did not consider quantization during the backward pass. We choose the weight with the smallest loss according to gradient descent. However, that would introduce a larger quantization error if it's in a " *narrow* " minima.

In contrast, if we consider quantization, a different updated weight will be selected in a " *wide* " minima with a much lower quantization error.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZGJhZGE1M2ZiYWVhYTM4ODU0NjAzOWU4NGRmYTEzNjJfYjMzOTU1Y2U5NTExMGIyYzQ2ZTg1MWI3NTQ3YzY2MmZfSUQ6NzY2NTczNDQ3Nzk5NzU1ODc1Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

As such, although PTQ has a lower loss in high precision (e.g., FP32), QAT results in a lower loss in lower precision (e.g., INT4) which is what we aim for.

### The Era of 1-bit LLMs: BitNet

Going to 4-bits as we saw before is already quite small but what if we were to reduce it even further?

This is where [BitNet](https://arxiv.org/pdf/2310.11453) comes in, representing the weights of a model single 1-bit, using either **-1** or **1** for a given weight.[3](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization#footnote-3-145531349)

It does so by injecting the quantization process directly into the Transformer architecture.

Remember that the Transformer architecture is used as the foundation of most LLMs and is composed of computations that involve linear layers:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=YTAxNDZmNDIxNzBiOGJkNzM4NjhiMWQxNTNkOGM4MWZfNTZhMzdiNGRiMGE0Mzc3Y2Y4YzI3ZTZhMmZlMzU0YzdfSUQ6NzY2NTczNDQ3NTU2ODk5MTE2MF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

These linear layers are generally represented with higher precision, like FP16, and are where most of the weights reside.

BitNet replaces these linear layers with something they call the **BitLlinear** :

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MGViNDZjNzRmOTE1MWJjNzE3NDc2OTMyZWRkZDMzODJfMGZkNTZlMzdiMTFkY2YwMjFjYzJhNzNhOGI4ZTUwMmRfSUQ6NzY2NTczNDQ3MDg1NDg1NTYzM18xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

A BitLinear layer works the same as a regular linear layer and calculates the output based on the weights multiplied by the activation.

In contrast, a BitLinear layer represents the weights of a model using 1-bit and activations using INT8:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=ZjZjMTAxYzUxNjk0YzFiYjdmMzA3MGY2N2RmOGJhODdfZWJhMzMyNmMwZDIzZjUxNDhjMmIzNjMwZjNlMzc0YWJfSUQ6NzY2NTczNDQ3OTQwNjY5NzQ0MF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

A BitLinear layer, like Quantization-Aware Training (QAT) performs a form of "fake" quantization during training to analyze the effect of quantization of the weights and activations:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MTcxMmY4MzdmNzgxNDFjNmU3MzE5MWE2N2ZkMmIyMWFfNDY1ODIxMWE1MjIxZDRhNWEyYTdlY2RkMDQ5ZWMxMDJfSUQ6NzY2NTczNDQ3MzYxODYwNzA5Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

  
**NOTE** : In the paper they used **γ** instead of **α** but since we used a throughout our examples, I'm using that. Also, note that **β** is not the same as we used in zero-point quantization but the average absolute value.

Let's go through the BitLinear step-by-step.

#### Weight Quantization

While training, the weights are stored in INT8 and then quantized to 1-bit using a basic strategy, called the *signum function.*

In essence, it moves the distribution of weights to be centered around 0 and then assigns everything left to 0 to be -1 and everything to the right to be 1:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=Y2FjYjhlNmExOTRlZjNjYzY0N2JmMWVlNmM4NzAyYzVfZGRmNjIyY2FiNzY2YmNiZDA5ZWEzYWYzNjkxNTA1YzJfSUQ6NzY2NTczNDQ3NjY1NTQ3OTc3Nl8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Additionally, it tracks a value **β (** *average* absolute value **)** that we will use later on for dequantization.

#### Activation Quantization

To quantize the activations, BitLinear makes use of *absmax quantization* to convert the activations from FP16 to INT8 as they need to be in higher precision for the matrix multiplication (×).

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MTIwZjU1YzRkMjIwYWQxYTEyNWUzMDIyYmZkZTIzY2ZfNjdiYjIxNjE5MjM0MzA3ZmM0ODA5MzNjMGQ3NGJiZjJfSUQ6NzY2NTczNDQ3NjYyNjEwMzI0OV8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Additionally, it tracks **α (** *highest* absolute value **)** that we will use later on for dequantization.

#### Dequantization

We tracked **α (** *highest absolute value of activations* **)** and **β (** *average absolute value of weights* **)** as those values will help us dequantize the activations back to FP16.

The output activations are rescaled with { **α** , γ} to dequantize them to the original precision:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MDQ4NzRhYzA3MWE4MjY2Y2IxOTI2ZDZmZTAxZGMzZjlfNWMxNmQyOGM0YThmZGZjNjQyYjI4MmQ5NWEyMGE0NzRfSUQ6NzY2NTczNDQ3MTIwMjg1MTgwNF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

And that's it! This procedure is relatively straightforward and allows models to be represented with only two values, either **-1** or **1**.

Using this procedure, the authors observed that as the model size grows, the smaller the performance gap between a 1-bit and FP16-trained becomes.

However, this is only for larger models (>30B parameters) and the gab with smaller models is still quite large.

### **All Large Language Models are in 1.58 Bits**

[BitNet 1.58b](https://arxiv.org/pdf/2402.17764) was introduced to improve upon the scaling issue previously mentioned.[4](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization#footnote-4-145531349)

In this new method, every single weight of the is not just **-1** or **1** , but can now also take **0** as a value, making it *ternary*. Interestingly, adding just the **0** greatly improves upon BitNet and allows for much faster computation.

#### The Power of 0

So why is adding 0 such a major improvement?

It has everything to do with *matrix multiplication*!

First, let's explore how matrix multiplication in general works. When calculating the output, we multiply a weight matrix by an input vector. Below, the first multiplication of the first layer of a weight matrix is visualized:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=MjNiMTM2OWY2N2U3ZmRmYmMzYjI2N2YxMjZhZDZjNWVfYWZmMGJjZTEwMDViNGM0YjRkNjJjZWU2MDcwZGExMjBfSUQ6NzY2NTczNDQ3NDAyOTYzMjQ4Ml8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Note that this multiplication involves two actions, **multiplying** individual weights with the input and then **adding** them all together.

BitNet 1.58b, in contrast, manages to forego the act of multiplication since ternary weights essentially tell you the following:

- 1: I want to add this value
- 0: I do not want this value
- -1: I want to subtract this value

As a result, you only need to perform addition if your weights are quantized to 1.58 bit:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=OTVmMDQ5NzBlNWUxZGE4YWM2ZDdhZTU2YTM3ODU1NDhfNjFkMThlYThhZTBjM2RjOGVjYmNhZTI4N2UzOTA4YjZfSUQ6NzY2NTczNDQ3MDQzOTUyMTI1NV8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

Not only can this speed up computation significantly, but it also allows for **feature filtering**.

By setting a given weight to 0 you can now ignore it instead of either adding or subtracting the weights as is the case with 1-bit representations.

#### Quantization

To perform weight quantization BitNet 1.58b uses *absmean* quantization which is a variation of the absmax quantization that we saw before.

It simply compresses the distribution of weights and uses the absolute mean ( **α** ) to quantize values. They are then rounded to either -1, 0, or 1:

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=M2RkNzkxOTUyOGU2ZjlkZGY2NDcxYjY1OTFiMTgwMzFfYmZmYTljZWJmNDI1MWRmMDRiMjllYzYzZTY2NTAyMjNfSUQ6NzY2NTczNDQ3MzIwMzQzNjQ5OF8xNzg3NDEzODc0OjE3ODc0MTc0NzRfVjM)

Compared to BitNet the activation quantization is the same except for one thing. Instead of scaling the activations to range  
$**0** , **2ᵇ⁻¹**$  
, they are now scaled to

$**\-2ᵇ⁻¹** , **2ᵇ⁻¹**$  
instead using *absmax quantization*.

And that's it! 1.58-bit quantization required (mostly) two tricks:

- Adding **0** to create ternary representations  
$-1, 0, 1$
- *absmean quantization* for weights

As a result, we get lightweight models due to having only 1.58 computationally efficient bits!

Hopefully, this was an accessible introduction to quantization! If you want to go deeper, I would suggest the following resources:

- A HuggingFace blog about the [**LLM.int8()**](https://huggingface.co/blog/hf-bitsandbytes-integration) quantization method: you can find the paper [here](https://arxiv.org/pdf/2208.07339).
- Another great HuggingFace blog about [quantization for](https://huggingface.co/blog/embedding-quantization) [**embeddings**](https://huggingface.co/blog/embedding-quantization).
- A blog about [Transformer Math 101](https://blog.eleuther.ai/transformer-math/), describing the basic math related to computation and memory usage for transformers.
- [This](https://huggingface.co/spaces/NyxKrage/LLM-Model-VRAM-Calculator) and [this](https://vram.asmirnov.xyz/) are two nice resources to calculate the ( **V)RAM** you need for a given model.
- If you want to know more about **QLoRA**[5](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization#footnote-5-145531349), a quantization technique for fine-tuning, it is covered extensively in my upcoming book: [Hands-On Large Language Models](https://www.amazon.com/Hands-Large-Language-Models-Understanding/dp/1098150961).
- A truly [amazing YouTube video](https://www.youtube.com/watch?v=mii-xFaPCrA) about **GPTQ** explained incredibly intuitively.

## Thank you for reading!

This concludes our journey in quantization! Hopefully, this post gives you a better understanding of the potential of quantization, GPTQ, GGUF, and BitNet. Who knows how small the models will be in the future?!

To see more visualizations related to LLMs and to support this newsletter, check out the book I wrote with Jay Alammar.

![](https://internal-api-drive-stream.feishu.cn/space/api/box/stream/download/authcode/?code=NDhjZWU1ZDdiOTk4ODU0ODI0NTE4NzhiM2UwNTkwYzRfNGNiZWFlOWE2MzVlZDUzNWM3ZDNjMDFhNDI5ZjQ1M2RfSUQ6NzY2NTczNDQ3ODQ2NzMyMDgwNl8xNzg3NDEzODc1OjE3ODc0MTc0NzVfVjM)

You can view the book on the [O'Reilly website](https://www.oreilly.com/library/view/hands-on-large-language/9781098150952/) or order the book on [Amazon](https://www.amazon.com/Hands-Large-Language-Models-Understanding/dp/1098150961). All code is uploaded to [Github](https://github.com/HandsOnLLM/Hands-On-Large-Language-Models).

If you are, like me, passionate about AI and/or Psychology, please feel free to add me on [**LinkedIn**](https://www.linkedin.com/in/mgrootendorst/), follow me on [**Twitter**](https://twitter.com/MaartenGr), or subscribe to my [**Newsletter**](http://maartengrootendorst.substack.com/):
